// WebViews can throw on access as well as on writes. Keep playing in memory
// and tell the caller when a save cannot survive a reload.
function storage(area:'localStorage'|'sessionStorage'){
  const fallback=new Map<string,string|null>()
  return {
    getItem(key:string){
      if(fallback.has(key))return fallback.get(key)??null
      try{return window[area].getItem(key)}catch{return null}
    },
    setItem(key:string,value:string){
      try{window[area].setItem(key,value);fallback.delete(key);return true}
      catch{
        fallback.set(key,value)
        // Don't restore a stale turn if overwriting a large save exceeded the quota.
        try{window[area].removeItem(key)}catch{}
        return false
      }
    },
    removeItem(key:string){
      try{window[area].removeItem(key);fallback.delete(key)}
      catch{fallback.set(key,null)}
    }
  }
}
export const preferencesStore=storage('localStorage')
export const tabStore=storage('sessionStorage')
