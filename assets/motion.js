/* Convoco motion — scroll-reveal driver. Vanilla, no deps.
   Adds .js-motion to <html> (the CSS hides [data-rv] only under
   that class, so no-JS / script failure = everything visible),
   reveals each [data-rv] once via IntersectionObserver, then
   disconnects. Reduced motion: marks all visible, no observer. */
(function(){
  function init(){
    var root=document.documentElement,
        els=document.querySelectorAll('[data-rv]');
    function all(){for(var i=0;i<els.length;i++)els[i].classList.add('rv-in');}
    try{
      if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){all();return;}
      root.classList.add('js-motion');
      if(!els.length)return;
      if(!('IntersectionObserver' in window)){all();return;}
      var left=els.length,
          io=new IntersectionObserver(function(es){
            for(var i=0;i<es.length;i++){
              if(es[i].isIntersecting){
                es[i].target.classList.add('rv-in');
                io.unobserve(es[i].target);
                if(--left<=0)io.disconnect();
              }
            }
          },{threshold:0.12,rootMargin:'0px 0px -8% 0px'});
      for(var j=0;j<els.length;j++)io.observe(els[j]);
    }catch(e){
      /* Never leave anything hidden: drop the gate, reveal all. */
      try{root.classList.remove('js-motion');all();}catch(_){}
    }
  }
  if(document.readyState==='loading')
    document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
