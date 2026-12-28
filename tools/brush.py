"""Regenerate the bundled display glyphs with fonttools[woff] from the installed OFL font."""
import pathlib,re,shutil,tempfile
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.merge import Merger
from fontTools.merge.options import Options
root=pathlib.Path(__file__).resolve().parents[1]
face=root/'node_modules/@fontsource/ma-shan-zheng'
dest=root/'public'
words='三国杀自制版零一二三四五六七八九十贰拾对局战报主忠反内地主农民先手后胜利阵亡魏蜀吴群势力获胜和局火雷酒桃'
words+='出牌阶段判定结果成功改判濒死救援连环响应请取舍无名客军师武将图鉴行军指南邀请好友加入房间我的战绩名帖离开管理集结领'
words+='聚众袁绍普通伤害体力技能跳过摸弃牌装备失效发动转移回复身亡使用获得结束准备回合请求目标确认对决选择抵消展示弃置重铸代出'
book=(root/'shared/book.ts').read_text()
words+=''.join(re.findall(r'''["']([\u4e00-\u9fff]{1,8})[（"']''',book))
chars=set(map(ord,words))
with tempfile.TemporaryDirectory() as tmp:
    sources=[]
    for file in sorted((face/'files').glob('*.woff2')):
        tt=TTFont(file)
        use=chars.intersection(tt.getBestCmap())
        if not use:continue
        chars-=use
        sub=subset.Subsetter()
        sub.populate(unicodes=use)
        sub.subset(tt)
        path=pathlib.Path(tmp)/(file.stem+'.ttf')
        tt.flavor=None
        tt.save(path)
        sources.append(str(path))
    opt=Options()
    opt.drop_tables=['GSUB','GPOS','GDEF']
    font=Merger(options=opt).merge(sources)
    font.flavor='woff2'
    font.save(dest/'brush-v1.woff2')
    print('Missing glyphs', ''.join(map(chr,chars)))
    shutil.copyfile(face/'LICENSE',dest/'MaShanZheng-LICENSE.txt')
