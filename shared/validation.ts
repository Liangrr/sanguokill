export function check(c:unknown,message:string):asserts c {if (!c) throw new Error(message)}
