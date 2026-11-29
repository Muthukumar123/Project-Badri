"use strict";
document.getElementById("year").textContent=String(new Date().getFullYear());
document.querySelectorAll("details").forEach(function(item){
  item.addEventListener("toggle",function(){if(item.open){
    document.querySelectorAll("details").forEach(function(other){if(other!==item)other.open=false;});
  }});
});