export function readListContext(storage,key,defaults){
 try{const saved=JSON.parse(storage.getItem(key));if(!saved||typeof saved!=='object')return defaults;return {filters:Object.fromEntries(Object.keys(defaults.filters).map(k=>[k,typeof saved.filters?.[k]==='string'||typeof saved.filters?.[k]==='number'?saved.filters[k]:defaults.filters[k]])),page:Number.isInteger(saved.page)&&saved.page>0?saved.page:1,pageSize:[10,20,50].includes(saved.pageSize)?saved.pageSize:10}}catch{return defaults}
}
export function saveListContext(storage,key,filters,pagination){try{storage.setItem(key,JSON.stringify({filters,page:pagination.page,pageSize:pagination.pageSize}))}catch{}}
