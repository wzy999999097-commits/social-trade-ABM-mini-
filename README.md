# 社会小生境 ABM 最小版

这是一个零依赖、可直接在浏览器打开的 ABM 原型。

打开方式：

1. 用浏览器打开 [index.html](C:/Users/asus/Documents/Codex/2026-04-26/abm/index.html)
2. 点击`开始`
3. 用`单步`观察每一轮变化

## 当前模型

- 主体：居民
- 场所：住房、公共空间、商铺
- 机制：移动、消费、邻里互动、店铺兴衰
- 输出：时间步、街区活力、平均满意度、活跃店铺数、趋势图

## 从哪里改

- 地图和地点：`app.js` 里的 `LOCATIONS`
- 主体属性：`app.js` 里的 `makeResident()`
- 去哪里活动：`app.js` 里的 `chooseTarget()`
- 社会互动和消费规则：`app.js` 里的 `applyInteractions()`
- 商铺兴衰：`app.js` 里的 `updateShops()`
- 指标计算：`app.js` 里的 `updateMetrics()`

## 适合下一步加的内容

- 增加第二类主体，比如商户、游客、管理者
- 把熟悉度做成真正的居民关系网络
- 给地点增加租金、容量、吸引力
- 增加政策冲击，比如改造、补贴、限流
- 把趋势图拆成更多指标
