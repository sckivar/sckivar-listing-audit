import {installDetailedAuditButton} from './detailed-audit-button.js';
installDetailedAuditButton({document,onError:message=>{
 const area=document.getElementById('message');
 area.textContent=message;
 area.scrollIntoView({behavior:'smooth',block:'center'});
}});
