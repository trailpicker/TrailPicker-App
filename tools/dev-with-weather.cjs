/* Local development only. No dependencies beyond Node and the existing Next install. */
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const children = new Set();
let stopping = false;
let next;
const log = message => console.log(`[trailpicker-dev] ${message}`);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function portOpen(port) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = open => { socket.destroy(); resolve(open); };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(750, () => done(false));
  });
}

// The Linux supervisor owns exactly one child. Closing its stdin requests
// graceful shutdown even when Windows closes the invoking console abruptly.
// The API key is sourced inside WSL, never put in Windows process arguments.
const linuxSupervisor = String.raw`
import os, select, signal, subprocess, sys, time
mode = sys.argv[1]
commands = {
    'dashboard': ['bash', 'start-weather.sh'],
    'api': ['.venv/bin/python', '-m', 'trailpicker_weather', 'api', '--port', '6061'],
    'geo': ['.venv/bin/python', '-m', 'geo_engine', 'serve'],
}
command = commands[mode]
child = subprocess.Popen(command, stdin=subprocess.DEVNULL, start_new_session=True)
stopping = False
def stop(signum, frame):
    global stopping
    stopping = True
for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(sig, stop)
try:
    while child.poll() is None and not stopping:
        ready, _, _ = select.select([sys.stdin], [], [], 0.5)
        if ready and not os.read(sys.stdin.fileno(), 4096):
            break
finally:
    if child.poll() is None:
        try:
            os.killpg(child.pid, signal.SIGINT)
        except ProcessLookupError:
            pass
        try:
            child.wait(timeout=8)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                child.wait()
sys.exit(child.returncode if child.returncode is not None and child.returncode >= 0 else 0)
`;

function shellQuote(s) { return "'" + s.replace(/'/g, "'\\''") + "'"; }

async function launchEngine(name, port) {
  if (await portOpen(port)) {
    log(`${name}: port ${port} already listening; leaving it untouched.`);
    return;
  }
  if (stopping) return;
  const isGeo = name === 'geo';
  const distro = (isGeo && process.env.TPG_WSL_DISTRO) || process.env.TPW_WSL_DISTRO || 'Ubuntu';
  // Geo/Water uses its own WSL project and virtual environment.
  const directory = isGeo ? process.env.TPG_WSL_ENGINE_DIR : process.env.TPW_WSL_ENGINE_DIR;
  const cd = directory ? `cd ${shellQuote(directory)}` : isGeo
    ? 'cd "$HOME/TrailPicker-Geo-Engine"'
    : 'cd "$HOME/trailpicker-weather"';
  const key = name === 'api' ? 'source "$HOME/.trailpicker-weather-api.env"; ' : '';
  // Encode multiline Python as hex to avoid Windows/WSL shell quoting issues.
  const hex = Buffer.from(linuxSupervisor).toString('hex');
  const python = `exec .venv/bin/python -c ${shellQuote(`exec(bytes.fromhex('${hex}'))`)} ${name}`;
  const script = `set -e; ${cd}; ${key}${python}`;
  const child = spawn('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', script], {
    cwd: root, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true,
  });
  const record = { child, name, closed: false };
  children.add(record);
  child.stdin.on('error', () => {});
  child.on('error', error => { log(`${name}: ${error.message}`); });
  child.on('close', code => {
    record.closed = true;
    children.delete(record);
    if (!stopping) log(`${name} exited (${code ?? 'signal'}); web development can continue.`);
  });
  log(`Starting ${name} on 127.0.0.1:${port}...`);
  for (let attempt = 0; attempt < 60 && !record.closed && !stopping; attempt++) {
    if (await portOpen(port)) { log(`${name}: port ${port} is listening.`); return; }
    await delay(500);
  }
  if (!stopping) log(`${name}: readiness not confirmed; check the engine logs above.`);
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  const owned = [...children];
  for (const { child } of owned) child.stdin.end();
  if (next && next.exitCode === null && next.signalCode === null) next.kill('SIGTERM');
  const deadline = Date.now() + 14000;
  while (owned.some(record => !record.closed) && Date.now() < deadline) await delay(100);
  for (const record of owned) if (!record.closed) record.child.kill();
  process.exitCode = code;
}

process.on('SIGINT', () => { void stop(130); });
process.on('SIGTERM', () => { void stop(143); });

async function main() {
  if (process.platform === 'win32') {
    await Promise.all([launchEngine('dashboard', 6060), launchEngine('api', 6061), launchEngine('geo', 6070)]);
  } else {
    log('Automatic engine startup is Windows/WSL only; starting Next.js normally.');
  }
  if (stopping) return;
  next = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', ...process.argv.slice(2)], {
    cwd: root, stdio: 'inherit',
  });
  next.on('error', error => { console.error(error.message); void stop(1); });
  next.on('close', (code, signal) => { void stop(code ?? (signal ? 1 : 0)); });
}
main().catch(error => { console.error(error.message); void stop(1); });

