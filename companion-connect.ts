/** One fixed extension recipient. No OAuth credentials or intelligence enter
 * this public bridge; the receipt stays in the fragment and is cleared at once.
 */
export function companionConnectResponse():Response{
 const nonce=crypto.randomUUID().replaceAll('-','');
 const body=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NeuralSynch</title><body><p role="status" id="status">Connecting NeuralSynch…</p><script nonce="${nonce}">
const p=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'',location.pathname);
const receipt=p.get('receipt'),request=p.get('request'),status=document.getElementById('status');
if(p.size!==2||!/^[a-f0-9]{64}$/.test(receipt||'')||!/^[a-f0-9]{64}$/.test(request||'')||!globalThis.chrome?.runtime?.sendMessage){status.textContent='Open NeuralSynch in Chrome to connect this conversation.';}
else{chrome.runtime.sendMessage('okgbjljfidaponnbmcmjlofahilpione',{type:'companion-link',receipt,request},response=>{const error=chrome.runtime.lastError;status.textContent=!error&&response?.connected===true?'Connected to NeuralSynch. Return to your conversation.':'The connection could not be confirmed. Return to the NeuralSynch panel and try again.';});}
</script></body></html>`;
 return new Response(body,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`}});
}
