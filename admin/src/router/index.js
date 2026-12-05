import { createRouter, createWebHashHistory } from 'vue-router'
import { ElMessage } from 'element-plus'
import Layout from '@/components/Layout.vue'
import { adminChildren, hasRouteRole } from './adminRoutes'
import { branding } from '@/state/branding'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录' }
  },
  {
    path: '/403',
    name: 'Forbidden',
    component: () => import('@/views/Forbidden.vue'),
    meta: { title: '无权访问' }
  },
  {
    path: '/',
    component: Layout,
    redirect: '/dashboard',
    children: adminChildren
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/dashboard'
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

router.onError((error) => {
  console.error('Admin route navigation failed:', error)
  ElMessage.error('页面暂时未能打开，请稍后重试')
})

router.beforeEach((to, from, next) => {
  document.title = to.meta.title ? `${to.meta.title} - ${branding.name}` : branding.name
  const token = localStorage.getItem('token')
  const userInfo = JSON.parse(localStorage.getItem('userInfo') || '{}')
  if (token && userInfo.role === 'dorm_manager' && (to.path === '/login' || to.path === '/dashboard')) return next('/verification')

  if (to.path === '/login') {
    if (token) return next('/dashboard')
    return next()
  }

  if (!token) return next('/login')

  if (to.path !== '/403' && !hasRouteRole(to, userInfo.role, userInfo.capabilities || [])) {
    return next('/403')
  }

  next()
})

export default router
