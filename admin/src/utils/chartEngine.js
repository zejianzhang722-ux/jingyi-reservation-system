import * as echarts from 'echarts/core'
import { BarChart, LineChart, PieChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, TitleComponent, DataZoomComponent, DatasetComponent, ToolboxComponent, GraphicComponent, AriaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

// Only ship the chart families used by the dashboard and statistics pages.
echarts.use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, LegendComponent, TitleComponent, DataZoomComponent, DatasetComponent, ToolboxComponent, GraphicComponent, AriaComponent, CanvasRenderer])
export const init = echarts.init
