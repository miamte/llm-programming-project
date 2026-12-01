import http from 'node:http';
import worker from '../dist/server/index.js';
const port=Number(process.env.PORT||3000);
http.createServer(async(req,res)=>{
 try {
  const chunks=[];let size=0;for await (const chunk of req){size+=chunk.length;if(size>8192){res.writeHead(413);res.end();return;}chunks.push(chunk)}
  const origin='http://localhost:'+port;
  const request=new Request(new URL(req.url,origin),{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
  const response=await worker.fetch(request,process.env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Server error')}
}).listen(port,'127.0.0.1',()=>console.log('Goreuda: http://localhost:'+port));
