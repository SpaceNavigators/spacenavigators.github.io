
/* Early startup/error probe: even a later graphics/script error becomes visible. */
window.__seleneRuntimeError = '';
window.addEventListener('error', function(e){
 window.__seleneRuntimeError=String(e.message||'Unknown script error').slice(0,180);
 var label=document.getElementById('runtime-msg');
 var led=document.getElementById('runtime-led');
 if(label)label.textContent='ERROR · OPEN DIAG';
 if(led)led.className='rt-led error';
});
window.addEventListener('unhandledrejection',function(e){
 window.__seleneRuntimeError=String(e.reason||'Promise rejection').slice(0,180);
});
document.addEventListener('DOMContentLoaded',function(){
 var label=document.getElementById('runtime-msg');
 if(label&&label.textContent.indexOf('JAVASCRIPT NOT LOADED')>=0)label.textContent='SCRIPT ACTIVE · STARTING';
});
