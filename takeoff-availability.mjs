// Availability belongs to a parcel, independent of the approved plans or
// estimate. An R71A parcel carries no availability entry.
export const statusLabels=Object.freeze({available:'Available',reserved:'Reserved',sold:'Sold'});
export function lotStatus(o){
 if(!o?.lot)return 'reserved';
 const item=o.lot.salesAvailability;
 if(item===undefined)return 'available';
 return item?.version===1&&typeof item.status==='string'&&Object.hasOwn(statusLabels,item.status)?item.status:'reserved';
}
export function setLotStatus(o,status){
 if(!o?.lot||typeof status!=='string'||!Object.hasOwn(statusLabels,status))return false;
 if(status==='available')delete o.lot.salesAvailability;
 else o.lot.salesAvailability={version:1,status};
 return true;
}
export const statusOptions=current=>Object.entries(statusLabels).map(([key,label])=>
 '<option value="'+key+'"'+(current===key?' selected':'')+'>'+label+'</option>').join('');
