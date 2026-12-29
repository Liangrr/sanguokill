// The original 5×5 sheets and the new diptych use different crop positions.
import {officers} from '../shared/book.ts'

// 每一行五张，中心点按两张原画图集分别校正，避免相邻立绘露边。
const variants='界曹操 界司马懿 界赵云 界关羽 界张飞 界马超 界黄盖 界吕布 界孙权 SP貂蝉 SP马超 SP孙尚香 神吕蒙 神周瑜 神诸葛亮 神曹操 神吕布 神司马懿 神刘备 神陆逊 神甘宁 神张辽 谋关羽 谋陆逊 星曹仁'.split(' ')
const atlas='SP曹仁 SP祖茂 黄忠 魏延 小乔 张角 庞统 荀彧 典韦 鲁肃 曹丕 孙坚 姜维 孙策 邓艾 王基 许攸 陆绩 陈到 毌丘俭 郝昭 徐盛 曹植 凌统 族荀谌 武陆抗 神赵云 SP赵云 神关羽 威曹操'.split(' ')
export function portraitStyle(id:number,avatar=false){
  const name=officers[id]?.name
  if(officers[id]?.group){
    const variant=variants.includes(name)
    const index=(variant?variants:atlas).indexOf(name)
    const rows=variant?5:6,width=avatar?540:524,height=rows*(avatar?142:102)
    const centers=variant?[.1,.297,.495,.697,.899]:[.105,.305,.50,.696,.897]
    const x=(centers[index%5]*width-50)/(width-100)*100
    const y=((Math.floor(index/5)+(avatar ? .43 : .5))*height/rows-50)/(height-100)*100
    return {backgroundImage:variant?'url(/variants.webp)':'url(/expansion.webp)',backgroundSize:width+'% '+height+'%',backgroundPosition:x+'% '+y+'%',backgroundRepeat:'no-repeat'}
  }
  if(name!=='华雄'&&name!=='袁术')return {backgroundPosition:(id%5*25)+'% '+Math.floor(id/5)*25+'%'}
  const left=name==='华雄'
  const sheet='url(/qun-duo.webp)'
  return avatar
    ?{backgroundImage:sheet,backgroundSize:'290% auto',backgroundPosition:(left?'13%':'89%')+' 0%'}
    :{backgroundImage:'linear-gradient(0deg,#0e0b0adc,transparent 24%),'+sheet,backgroundSize:'100% 100%,202% 100%',backgroundPosition:left?'left top':'right top'}
}
