const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSource } = require('../helpers/load-source.cjs');
const KEY = 'TRAILPICKER_ADMIN_USER_ID';
const missing = new Error('not found');
function setup(session, user, configured) {
  const old = process.env[KEY];
  if (configured === undefined) delete process.env[KEY]; else process.env[KEY] = configured;
  let queries = 0;
  const guard = loadSource('lib/dev-access.ts', {
    '@/auth': { auth: async () => session },
    '@/lib/prisma': { prisma: { user: { findUnique: async query => { queries++; assert.deepEqual(query, { where: { email: session.user.email }, select: { id: true, username: true } }); return user; } } } },
    'next/navigation': { notFound: () => { throw missing; } },
  });
  return { guard, queries: () => queries, restore: () => { if (old === undefined) delete process.env[KEY]; else process.env[KEY] = old; } };
}
const session = { user: { email: 'test@example.invalid' } };
const admin = { id: 'owner-id', username: 'admin' };
for (const [name, s, u, cfg, allowed, count] of [
  ['configured signed-in admin', session, admin, 'owner-id', true, 1],
  ['signed-out', null, admin, 'owner-id', false, 0],
  ['missing session email', { user: {} }, admin, 'owner-id', false, 0],
  ['missing configuration', session, admin, undefined, false, 0],
  ['blank configuration', session, admin, '  ', false, 0],
  ['username alone cannot authorize', session, {...admin,id:'other-id'}, 'owner-id', false, 1],
  ['ID alone cannot authorize', session, {...admin,username:'other'}, 'owner-id', false, 1],
  ['deleted database account', session, null, 'owner-id', false, 1],
  ['username casing must be exact', session, {...admin,username:'ADMIN'}, 'owner-id', false, 1],
  ['configuration whitespace tolerated', session, admin, ' owner-id ', true, 1],
]) test(name, async () => {
  const { guard, queries, restore } = setup(s,u,cfg);
  try { if (allowed) await guard.requireDevAccess(); else await assert.rejects(guard.requireDevAccess(), e=>e===missing); assert.equal(queries(),count); }
  finally { restore(); }
});
test('profile reservation uses immutable ID, fails closed', () => {
  const {guard,restore} = setup(session,admin,'owner-id');
  try { assert.equal(guard.isConfiguredAdminId('owner-id'),true); assert.equal(guard.isConfiguredAdminId('other-id'),false); delete process.env[KEY]; assert.equal(guard.isConfiguredAdminId('owner-id'),false); } finally {restore();}
});
for (const [name, id, configured, username, allowed] of [
  ['admin may keep reserved name', 'owner-id', 'owner-id', 'admin', true],
  ['other account cannot claim admin even with mixed case', 'other-id', 'owner-id', 'AdMiN', false],
  ['reserved name denied without configuration', 'owner-id', undefined, 'admin', false],
  ['ordinary username remains editable', 'other-id', 'owner-id', 'hiker', true],
]) test(name, async () => {
  const old = process.env[KEY];
  if(configured===undefined) delete process.env[KEY]; else process.env[KEY]=configured;
  let writes=0;
  const redirected=new Error('redirect');
  const {guard,restore}=setup(session,{id,username},configured);
  try {
    const {updateProfile}=loadSource('app/profile/actions.ts',{
      '@/auth':{auth:async()=>session},
      '@/lib/prisma':{prisma:{user:{findUnique:async()=>({id}),update:async({where,data})=>{writes++;assert.equal(where.id,id);assert.equal(data.username,username.toLowerCase());}}}},
      '@/lib/dev-access':guard,
      '@/lib/build-history':{}, '@/app/build/actions':{},
      'next/cache':{revalidatePath:()=>{}},'next/navigation':{redirect:()=>{throw redirected;}},
    });
    const form=new FormData(); form.set('name','Test user'); form.set('username',username);
    await assert.rejects(updateProfile(form), e=>allowed?e===redirected:/reserved/.test(e.message));
    assert.equal(writes,allowed?1:0);
  } finally {restore();if(old===undefined) delete process.env[KEY];else process.env[KEY]=old;}
});
test('page does not render the playground when the server guard denies access', async()=>{
  let renders=0;
  const load=allowed=>loadSource('app/dev/page.tsx',{
    '@/lib/dev-access':{requireDevAccess:async()=>{if(!allowed)throw missing;}},
    '@/components/dev/DesignPlayground':{default:()=>null},
    'react/jsx-runtime':{jsx:()=>{renders++;return 'playground';}},
  });
  await assert.rejects(load(false).default(),e=>e===missing);assert.equal(renders,0);
  assert.equal(await load(true).default(),'playground');assert.equal(renders,1);
});
