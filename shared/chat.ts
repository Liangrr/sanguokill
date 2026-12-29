// Room chat has its own sequence. No moves, private seats or chat text in game snapshots.
export const CHAT_HISTORY=100
export const CHAT_LENGTH=80
export const CHAT_BURST=3
export const CHAT_WINDOW=5000
export type ChatLine={
  seq:number,from:string,seat:number,name:string,hero?:number,at:number,text:string
}
export type ChatState={code:string,channel:string,members:string[],history?:ChatLine[]}
export type ChatSend={channel:string,id:string,text:string}
export type ChatReply={ok:boolean,error?:string}

export function cleanChat(text:string){
  // Preserve joined emoji, discard invisible direction overrides and flatten pasted lines.
  return text.replace(/\s+/gu,' ').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu,'').trim()
}
export function nickname(raw:string){
  const name=cleanChat(raw)
  return /[^\s\p{Cf}\p{M}]/u.test(name)&&Array.from(name).length<=10?name:''
}
export function chatProblem(text:string){
  if(!/[^\s\p{Cf}\p{M}]/u.test(text))return '请输入聊天内容'
  if(Array.from(text).length>CHAT_LENGTH)return '每条最多 '+CHAT_LENGTH+' 个字'
  return ''
}
