// The original 5×5 sheets and the new diptych use different crop positions.
import {officers} from '../shared/book'

export function portraitStyle(id:number,avatar=false){
  const name=officers[id]?.name
  if(name!=='华雄'&&name!=='袁术')return {backgroundPosition:(id%5*25)+'% '+Math.floor(id/5)*25+'%'}
  const left=name==='华雄'
  const sheet='url(/qun-duo.webp)'
  return avatar
    ?{backgroundImage:sheet,backgroundSize:'290% auto',backgroundPosition:(left?'13%':'89%')+' 0%'}
    :{backgroundImage:'linear-gradient(0deg,#0e0b0adc,transparent 24%),'+sheet,backgroundSize:'100% 100%,202% 100%',backgroundPosition:left?'left top':'right top'}
}
