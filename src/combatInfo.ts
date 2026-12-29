import {card,delayed,kind,slashTone,slash} from '../shared/classic'
import type {ClassicView,Choice} from '../shared/classic'
import {officers} from '../shared/book'
import {publicDamage} from '../shared/impact'
const techniques=(v:ClassicView,i:number)=>[v.ps[i].hero,v.ps[i].second].flatMap(id=>id==null?[]:officers[id].skills.map(x=>x[0].split('（')[0]))
export function targetReason(v:ClassicView,o:Choice,i:number,ids:number[],ts:number[]){
  const t=v.ps[i],me=v.ps[v.me],n=o.label.split(' · ')[0],skills=techniques(v,i)
  if(t.dead)return '该角色已阵亡'
  if(o.links)return ts.length?'不在持刀者可攻击范围内':'先选有武器且能出杀的其他角色'
  if(o.byCard)return !ids.length?'请先选要弃置的牌':'弃牌后目标超出攻击范围'
  if(n==='火攻')return i===v.me?'火攻自己需另有手牌':'目标没有可展示的手牌'
  if(i===v.me)return '此操作不能指定自己'
  if(['顺手牵羊','乐不思蜀'].includes(n)&&skills.includes('谦逊'))return '谦逊 · 不能成为此牌目标'
  if(t.delay.some(c=>delayed(t,c)===n))return '判定区已有'+n
  if(['顺手牵羊','过河拆桥','奇袭'].includes(n)&&!t.count&&!t.gear.length&&!t.delay.length)return '该角色的三个区域均无牌'
  if(['顺手牵羊','兵粮寸断'].includes(n)&&t.dist>1)return '距离为 '+t.dist+'，此牌需要距离 1'
  if(slash(n)||['龙胆','武圣','激将','武神','龙怒','伪溃','龙魂','丈八蛇矛','朱雀羽扇','决斗'].includes(n)){
    if(!t.count&&skills.includes('空城'))return '空城 · 不能指定没有手牌的目标'
    if(v.forcedTarget!=null&&n!=='决斗')return '同疾 · 本次杀须先指定袁术'
    if(t.dist>me.range&&n!=='决斗')return '距离 '+t.dist+'，超出攻击范围 '+me.range
  }
  if(['青囊','结姻','良助'].includes(n)&&t.hp===t.max)return '目标体力已满'
  if(['缔盟','离间'].includes(n))return '请选择符合条件的两名其他角色'
  return n+' · 不符合技能目标条件，请点身份徽章查看说明'
}
export function forecast(v:ClassicView,i:number,n:string,cost:number[],cid?:number){
  const user=v.ps[v.me],t=v.ps[i],name=(j:number)=>officers[v.ps[j].hero].name
  const wield=(s:string)=>user.gear.some(id=>!cost.includes(id)&&card(id)===s)
  const armor=(j:number)=>card(v.ps[j].gear.find(id=>kind(id)==='防具')??-1)
  const attack=n!=='火攻',pierce=attack&&(v.piercing||wield('青釭剑'))
  const element=n==='火攻'||n==='火杀'?'fire':n==='雷杀'?'thunder':'normal'
  const base=attack?1+Number(v.drunk)+Number(v.naked)+Number(!t.count&&wield('古锭刀')):1
  if(attack&&!pierce&&armor(i)==='藤甲'&&n==='杀')return name(i)+' · 藤甲抵挡'
  if(attack&&!pierce&&armor(i)==='仁王盾'&&slashTone(cid!=null?[cid]:cost)==='black')return name(i)+' · 仁王盾抵挡'
  const amount=publicDamage(base,element,pierce?'':armor(i),t.marks)
  const linked=amount&&element!=='normal'&&t.linked?v.ps.flatMap((u,j)=>j===i||!u.linked||u.dead?[]:[name(j)+' '+publicDamage(amount,element,armor(j),u.marks)]):[]
  return name(i)+' · 预计 '+amount+' 点'+(element==='fire'?'火焰':element==='thunder'?'雷电':'伤害')+(pierce?' · 无视防具':'')+(linked.length?' · 传导至 '+linked.join('、'):'')
}
export function skillState(v:ClassicView,i:number,s:string){
  const marks=v.ps[i].marks??{},used=v.usedBy?.[i]?.includes(s)??(v.turn===i&&v.usedSkills?.includes(s))
  if(['涅槃','绽火','业炎'].includes(s))return marks[s]?'限定 · 已发动':'限定 · 余 1 次'
  if(['拜印','志继','魂姿','返乡'].includes(s))return marks[s]?'已觉醒':'未觉醒'
  if(used)return s==='无前'?'本回合生效':'本回合已用'
  if(s==='七星')return '余 '+(marks.星??0)+' 星'
  if(s==='狂暴')return '暴怒 '+(marks.暴怒??0)
  if(s==='军略')return '军略 '+(marks.军略??0)
  if(i===v.me&&v.opts.some(o=>o.label.split(' · ')[0]===s))return '可发动'
  return ''
}
