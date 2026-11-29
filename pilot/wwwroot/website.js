"use strict";
document.getElementById("year").textContent=String(new Date().getFullYear());
document.querySelectorAll("details").forEach(function(item){
  item.addEventListener("toggle",function(){if(item.open){
    document.querySelectorAll("details").forEach(function(other){if(other!==item)other.open=false;});
  }});
});
(function(){
 var toggle=document.getElementById('assistant-launch');
 var dialog=document.getElementById('assistant-dialog');
 var close=document.getElementById('assistant-close');
 var answer=document.getElementById('assistant-response');
 var form=document.getElementById('site-assistant-form');
 toggle.addEventListener('click',function(){
   dialog.hidden=!dialog.hidden;toggle.setAttribute('aria-expanded',String(!dialog.hidden));
 });
 close.addEventListener('click',function(){dialog.hidden=true;toggle.setAttribute('aria-expanded','false');});
 fetch('/api/public/capabilities').then(function(x){return x.json();}).then(function(data){
   answer.textContent=data.ai?'AI helper connected. Ask a short question.':
     'AI provider is not configured. Questions will show a setup message, never an invented answer.';
 }).catch(function(){answer.textContent='Checking AI connection is unavailable.';});
 form.addEventListener('submit',async function(ev){
   ev.preventDefault();var text=String(form.elements.question.value||'').trim();if(!text)return;
   var button=form.querySelector('button');button.disabled=true;answer.textContent='Contacting live AI…';
   try{
     var response=await fetch('/api/public/assistant',{method:'POST',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text})});
     var result=await response.json();
     answer.textContent=response.ok?result.answer:(result.error||result.title||'Provider unavailable.');
     if(response.ok)form.elements.question.value='';
   }catch(error){answer.textContent='Could not reach the service. No answer generated.';}
   finally{button.disabled=false;}
 });
})();
