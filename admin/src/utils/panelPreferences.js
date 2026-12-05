export function createPanelPreferences(storage,key,allowed,defaults) {
 const valid = values => [...new Set(values.filter(item=>allowed.includes(item)))]
 return {
  load(){try{const value=JSON.parse(storage.getItem(key));return Array.isArray(value)?valid(value):valid(defaults)}catch{return valid(defaults)}},
  save(values){try{storage.setItem(key,JSON.stringify(valid(values)));return true}catch{return false}}
 }
}
