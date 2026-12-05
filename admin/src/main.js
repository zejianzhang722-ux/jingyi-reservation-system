import { formatAdminTime, formatAdminCell } from './utils/dateTime'
import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import zhCn from 'element-plus/dist/locale/zh-cn.mjs'
import * as ElementPlusIconsVue from '@element-plus/icons-vue'
import './styles/global.css'
import App from './App.vue'
import router from './router'
import { createPinia } from 'pinia'
import AdminDataTable from './components/admin/DataTable.vue'

const app = createApp(App)
app.config.globalProperties.$formatAdminTime = formatAdminTime
app.config.globalProperties.$formatAdminCell = formatAdminCell

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component)
}

app.use(createPinia())
app.use(router)
app.use(ElementPlus, { locale: zhCn })
app.component('AdminDataTable',AdminDataTable)
app.mount('#app')
