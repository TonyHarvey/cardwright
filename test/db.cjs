// Live-source checks. Needs PostgreSQL at PGPORT and `npm i --no-save ldapjs` for a throwaway LDAP server.
const { query } = require('../desktop/db.cjs'), ldap = require('ldapjs');
(async () => {
  const pg = { kind: 'postgres', host: 'localhost', port: process.env.PGPORT, database: 'postgres', user: 'postgres', password: '', tls: 'off' };
  console.log('postgres', await query({ ...pg, sql: 'select * from people' }));
  for (const sql of ['delete from people', 'select 1; drop table people', "with x as (delete from people returning *) select * from x"]) console.log('refused:', await query({ ...pg, sql }).then(() => 'NOT REFUSED', e => e.message));
  const s = ldap.createServer(); s.bind('cn=reader', (q, r, n) => (q.credentials === 'pw' ? (r.end(), n()) : n(new ldap.InvalidCredentialsError())));
  s.search('dc=example', (q, r, n) => { r.send({ dn: 'cn=a,dc=example', attributes: { givenname: 'Amira', sn: 'Haddad', thumbnailphoto: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) } }); r.end(); n(); });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); const l = { kind: 'ldap', host: s.url, user: 'cn=reader', password: 'pw', base: 'dc=example', filter: '(objectClass=*)', attrs: 'givenname,sn,title,thumbnailphoto' };
  console.log('ldap', await query(l)); console.log('wrong password:', await query({ ...l, password: 'x' }).then(() => 'ACCEPTED', e => e.name || e.message)); s.close(); process.exit();
})();
