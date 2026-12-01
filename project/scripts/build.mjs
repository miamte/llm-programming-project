import fs from 'node:fs';
import vm from 'node:vm';
const assets={};for(const file of fs.readdirSync('public')){const ext=file.split('.').pop();const type={html:'text/html',js:'application/javascript',css:'text/css'}[ext];if(type)assets['/'+file]={body:fs.readFileSync('public/'+file,'utf8'),type:type+'; charset=utf-8'}}
const ctx=vm.createContext({});const markets=vm.runInContext(assets['/marketplaces.js'].body+';allMarkets.map(({name,domain,group})=>({name,domain,group}))',ctx);
fs.mkdirSync('dist/server',{recursive:true});fs.mkdirSync('dist/.openai',{recursive:true});const code=fs.readFileSync('worker/handler.mjs','utf8')+'\nexport default makeWorker('+JSON.stringify(assets)+','+JSON.stringify(markets)+');\n';fs.writeFileSync('dist/server/index.js',code);if(fs.existsSync('.openai/hosting.json'))fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
