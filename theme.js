(function(){
  const key='oreo-trade-note-theme-v1';
  const root=document.documentElement,system=window.matchMedia('(prefers-color-scheme: dark)');
  let chosen=null;
  try{const saved=localStorage.getItem(key);if(saved==='light'||saved==='dark')chosen=saved;}catch{}
  const active=()=>chosen||(system.matches?'dark':'light');
  function apply(){
    const dark=active()==='dark';
    root.dataset.theme=dark?'dark':'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#0c1825':'#142538');
    const button=document.getElementById('themeToggle');
    if(button)button.textContent=dark?'ライトに切替':'ダークに切替';
  }
  apply();
  document.addEventListener('DOMContentLoaded',()=>{
    const button=document.getElementById('themeToggle');if(!button)return;
    apply();button.hidden=false;
    button.addEventListener('click',()=>{chosen=active()==='dark'?'light':'dark';try{localStorage.setItem(key,chosen);}catch{}apply();});
    system.addEventListener?.('change',()=>{if(!chosen)apply();});
  });
})();
