import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const pkg=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
assert.ok(Number(process.versions.node.split('.')[0])>=20,'Node 20+ required');
for(const name of ['build','start','test'])assert.ok(pkg.scripts[name],name);
for(const file of ['public/index.html','worker/handler.mjs','scripts/test.mjs','proposal.md','AGENTS.md'])await access(new URL(file,root));
console.log('Required project entry points and package scripts found');
