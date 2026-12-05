// 轻量图表组件：折线（多序列）与环形（占比），无第三方依赖
Component({
  properties: {
    type: { type: String, value: 'line' },
    labels: { type: Array, value: [] },
    series: { type: Array, value: [] },
    segments: { type: Array, value: [] },
    height: { type: Number, value: 180 }
  },
  data: { empty: false },
  observers: {
    'labels, series, segments, type': function () { this.draw() }
  },
  lifetimes: {
    ready: function () { this.draw() }
  },
  methods: {
    draw: function () {
      var that = this
      wx.createSelectorQuery().in(this).select('#chart').fields({ node: true, size: true }).exec(function (res) {
        var item = res && res[0]
        if (!item || !item.node) return
        var canvas = item.node
        var ctx = canvas.getContext('2d')
        var dpr = wx.getSystemInfoSync().pixelRatio || 2
        canvas.width = item.width * dpr
        canvas.height = item.height * dpr
        ctx.scale(dpr, dpr)
        ctx.clearRect(0, 0, item.width, item.height)
        if (that.data.type === 'donut') that.drawDonut(ctx, item.width, item.height)
        else that.drawLine(ctx, item.width, item.height)
      })
    },
    drawLine: function (ctx, width, height) {
      var labels = this.data.labels || []
      var series = (this.data.series || []).filter(function (s) { return s && s.data && s.data.length })
      var empty = !labels.length || !series.length
      this.setData({ empty: empty })
      if (empty) return
      var padLeft = 28, padRight = 10, padTop = 14, padBottom = 22
      var plotW = width - padLeft - padRight
      var plotH = height - padTop - padBottom
      var max = 1
      series.forEach(function (s) { s.data.forEach(function (v) { if (Number(v) > max) max = Number(v) }) })
      max = Math.ceil(max * 1.2) || 1
      ctx.strokeStyle = '#eef2f6'
      ctx.lineWidth = 1
      for (var i = 0; i <= 3; i++) {
        var y = padTop + plotH * i / 3
        ctx.beginPath(); ctx.moveTo(padLeft, y); ctx.lineTo(width - padRight, y); ctx.stroke()
      }
      ctx.fillStyle = '#9aa7b4'
      ctx.font = '10px sans-serif'
      ctx.fillText(String(max), 2, padTop + 4)
      ctx.fillText('0', 2, padTop + plotH)
      var stepX = labels.length > 1 ? plotW / (labels.length - 1) : 0
      labels.forEach(function (label, index) {
        if (labels.length > 7 && index % 2) return
        ctx.fillText(String(label), padLeft + stepX * index - 8, height - 6)
      })
      series.forEach(function (s) {
        ctx.strokeStyle = s.color || '#2f7fd8'
        ctx.lineWidth = 2
        ctx.beginPath()
        s.data.forEach(function (value, index) {
          var x = padLeft + stepX * index
          var y = padTop + plotH - (Number(value) / max) * plotH
          if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
        })
        ctx.stroke()
        ctx.fillStyle = s.color || '#2f7fd8'
        s.data.forEach(function (value, index) {
          var x = padLeft + stepX * index
          var y = padTop + plotH - (Number(value) / max) * plotH
          ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill()
        })
      })
    },
    drawDonut: function (ctx, width, height) {
      var segments = (this.data.segments || []).filter(function (s) { return Number(s.value) > 0 })
      var total = segments.reduce(function (sum, s) { return sum + Number(s.value) }, 0)
      this.setData({ empty: !total })
      if (!total) return
      var cx = width / 2, cy = height / 2
      var radius = Math.min(width, height) / 2 - 8
      var inner = radius * 0.62
      var angle = -Math.PI / 2
      segments.forEach(function (segment) {
        var sweep = (Number(segment.value) / total) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, radius, angle, angle + sweep)
        ctx.closePath()
        ctx.fillStyle = segment.color || '#2f7fd8'
        ctx.fill()
        angle += sweep
      })
      ctx.globalCompositeOperation = 'destination-out'
      ctx.beginPath(); ctx.arc(cx, cy, inner, 0, Math.PI * 2); ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#1f2d3d'
      ctx.font = 'bold 16px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(String(total), cx, cy + 2)
      ctx.font = '10px sans-serif'
      ctx.fillStyle = '#8a99a8'
      ctx.fillText('总计', cx, cy + 18)
      ctx.textAlign = 'left'
    }
  }
})
