// Explicit mock for tests of unrelated domain validation with minimal fake DBs.
// Concurrency tests exercise the real token and transaction implementation.
const tokens = Object.fromEntries(['food','route','details','logistics','timing','water','bookings','resources'].map(key=>[key,`test-${key}`]));
module.exports = { guardBuildEdit: async()=>tokens, currentBuildEditTokens: async()=>tokens, withEditConflictResult: work=>work(), BuildEditConflict: Error };
