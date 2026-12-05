<template>
  <el-container class="layout-container">
    <el-aside :width="isCollapse ? '64px' : '240px'" class="layout-aside">
      <div class="logo-container">
        <div class="logo-mark">敬</div>
        <transition name="fade">
          <div v-show="!isCollapse" class="logo-copy">
            <span class="logo-text">{{ branding.name }}</span>
            <span class="logo-subtitle">{{ workspaceLabel }}</span>
          </div>
        </transition>
      </div>

      <el-menu
        ref="menuRef"
        :default-active="activeMenu"
        :collapse="isCollapse"
        :collapse-transition="false"
        :default-openeds="openGroups"
        :key="navigationStateKey"
        router
        background-color="transparent"
        text-color="rgba(255,255,255,0.72)"
        active-text-color="#FFFFFF"
        class="aside-menu"
        @open="handleGroupOpen"
        @close="handleGroupClose"
      >
        <el-sub-menu v-for="section in navigation" :key="section.key" :index="section.key">
          <template #title>
            <el-icon><component :is="section.icon" /></el-icon>
            <span>{{ section.title }}</span>
          </template>
          <el-menu-item
            v-for="item in section.children"
            :key="item.path"
            :index="item.path"
          >
            <el-icon><component :is="item.icon" /></el-icon>
            <template #title>
              <span>{{ item.title }}</span>
            </template>
          </el-menu-item>
        </el-sub-menu>
      </el-menu>
    </el-aside>

    <el-container class="main-container">
      <el-header class="layout-header">
        <div class="header-content">
          <div class="header-left">
            <el-button
              text
              class="collapse-btn"
              :aria-label="collapseButtonLabel"
              :title="collapseButtonLabel"
              @click="isCollapse = !isCollapse"
            >
              <el-icon>
                <Fold v-if="!isCollapse" />
                <Expand v-else />
              </el-icon>
            </el-button>
            <div class="route-summary">
              <el-breadcrumb separator="/" class="breadcrumb">
                <el-breadcrumb-item>管理后台</el-breadcrumb-item>
                <el-breadcrumb-item v-if="currentParent">{{ currentParent }}</el-breadcrumb-item>
                <el-breadcrumb-item>{{ currentTitle }}</el-breadcrumb-item>
              </el-breadcrumb>
              <transition name="title-slide" mode="out-in">
                <div class="page-title-row" :key="route.fullPath">
                  <span class="page-title">{{ currentTitle }}</span>
                  <span class="page-subtitle">{{ currentDescription }}</span>
                </div>
              </transition>
            </div>
          </div>
          <div class="header-right">
            <el-button class="quick-btn" :icon="Search" circle @click="quickSearchVisible = true" />
            <el-popover
              v-if="userStore.userInfo.role !== 'dorm_manager'"
              v-model:visible="notificationsVisible"
              placement="bottom-end"
              :width="348"
              trigger="manual"
              :aria-label="unreadCount > 0 ? `消息中心，有 ${unreadCount} 条未读` : '消息中心'"
            >
              <template #reference>
                <el-button
                  class="quick-btn notify-btn"
                  :icon="Bell"
                  circle
                  :aria-label="unreadCount > 0 ? `消息中心，有 ${unreadCount} 条未读` : '消息中心'"
                  @click="toggleNotifications"
                >
                  <span
                    v-if="unreadCount > 0"
                    class="pending-badge"
                    role="status"
                    :aria-label="`有 ${unreadCount} 条未读消息`"
                  >{{ unreadCount }}</span>
                </el-button>
              </template>
              <div class="notify-panel">
                <div class="notify-panel-header">
                  <span class="notify-panel-title">消息中心</span>
                  <el-button
                    link
                    type="primary"
                    size="small"
                    :disabled="unreadCount === 0"
                    @click="handleMarkAllRead"
                  >标记全部已读</el-button>
                </div>
                <div v-loading="notifyLoading" class="notify-list">
                  <div
                    v-for="item in notifications"
                    :key="item.id"
                    class="notify-item"
                    :class="{ unread: !item.is_read }"
                    @click="handleNotifyClick(item)"
                  >
                    <div class="notify-item-title">{{ item.title }}</div>
                    <div class="notify-item-content">{{ item.content }}</div>
                    <div class="notify-item-time">{{ formatNotifyTime(item.created_at) }}</div>
                  </div>
                  <el-empty
                    v-if="!notifyLoading && notifications.length === 0"
                    description="暂无消息"
                    :image-size="56"
                  />
                </div>
              </div>
            </el-popover>
            <el-tag type="warning" effect="light">{{ roleLabel }}</el-tag>
            <el-dropdown @command="handleCommand">
              <span class="user-info">
                <el-avatar :size="32" class="user-avatar">{{ avatarText }}</el-avatar>
                <span class="user-name">{{ displayName }}</span>
              </span>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="dashboard">
                    <el-icon><DataBoard /></el-icon>工作台
                  </el-dropdown-item>
                  <el-dropdown-item v-if="userStore.userInfo.role === 'super_admin'" command="app-settings">
                    <el-icon><Setting /></el-icon>小程序信息设置
                  </el-dropdown-item>
                  <el-dropdown-item divided command="logout">
                    <el-icon><SwitchButton /></el-icon>退出登录
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>
      </el-header>

      <el-main class="layout-main">
        <router-view v-slot="{ Component, route: viewRoute }">
          <transition name="route-fade" mode="out-in">
            <component :is="Component" :key="viewRoute.fullPath" />
          </transition>
        </router-view>
      </el-main>
    </el-container>

    <el-dialog append-to-body v-model="quickSearchVisible" title="快速导航" width="520px" class="quick-search-dialog">
      <el-input v-model="quickKeyword" placeholder="输入功能名称，例如：预约、账号、黑名单" clearable autofocus />
      <div class="quick-list">
        <div
          v-for="(item, index) in filteredQuickEntries"
          :key="item.path"
          class="quick-item"
          :style="{ animationDelay: `${index * 32}ms` }"
          @click="goQuick(item.path)"
        >
          <div>
            <div class="quick-title">{{ item.title }}</div>
            <div class="quick-description">{{ item.description }}</div>
          </div>
          <el-icon><ArrowRight /></el-icon>
        </div>
        <el-empty v-if="!filteredQuickEntries.length" description="没有匹配的功能" :image-size="80" />
      </div>
    </el-dialog>
  </el-container>
</template>

<script setup>
import { formatAdminTime } from '@/utils/dateTime'
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search, Bell } from '@element-plus/icons-vue'
import { useUserStore } from '@/store/user'
import { branding, loadBranding } from '@/state/branding'
import { buildNavigation, getNavigationSectionForRoute } from '@/router/adminRoutes'
import { getPendingCount } from '@/api/reservation'
import { getNotifications, getUnreadCount, markRead, markAllRead } from '@/api/notification'
import {
  createNavigationMenuSync,
  ensureActiveGroup,
  findActiveGroupKey,
  getNavigationStorageKey,
  getWorkspaceLabel,
  loadOpenGroups,
  saveOpenGroups
} from '@/utils/navigationState'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
loadBranding()
const isCollapse = ref(false)
const quickSearchVisible = ref(false)
const quickKeyword = ref('')
const pendingCount = ref(0)
const notificationsVisible = ref(false)
const notifications = ref([])
const unreadCount = ref(0)
const notifyLoading = ref(false)
const openGroups = ref([])
const menuRef = ref(null)
const menuSync = createNavigationMenuSync()
let pendingRequestVersion = 0
let menuSyncDepth = 0

const activeMenu = computed(() => route.path)
const currentTitle = computed(() => route.meta.title || '工作台')
const currentDescription = computed(() => route.meta.description || '功能房预约管理后台')
const currentParent = computed(() => getNavigationSectionForRoute(route.name) || route.meta.parent || '')
const collapseButtonLabel = computed(() => isCollapse.value ? '展开侧栏' : '收起侧栏')
const navigation = computed(() => buildNavigation(userStore.userInfo.role || 'admin', userStore.userInfo.capabilities || []))
const workspaceLabel = computed(() => getWorkspaceLabel(userStore.userInfo.role))
const navigationStateKey = computed(() => getNavigationStorageKey(userStore.userInfo))
const quickEntries = computed(() => navigation.value.flatMap(section => section.children))
const filteredQuickEntries = computed(() => {
  const keyword = quickKeyword.value.trim().toLowerCase()
  if (!keyword) return quickEntries.value
  return quickEntries.value.filter(item => `${item.title} ${item.description}`.toLowerCase().includes(keyword))
})
const displayName = computed(() => {
  const name = userStore.userInfo.realName || userStore.userInfo.username || '管理员'
  return ['super_admin', 'superadmin'].includes(userStore.userInfo.role) && name === '超级管理员' ? '导生会会长团' : name
})
const avatarText = computed(() => displayName.value.charAt(0))

const roleMap = {
  dorm_manager: '宿管',
  super_admin: '导生会会长团',
  admin: '导生管理员',
  counselor: '辅导员'
}

const roleLabel = computed(() => roleMap[userStore.userInfo.role] || '管理员')

async function loadPendingCount() {
  if (userStore.userInfo.role === 'dorm_manager') { pendingCount.value = 0; return }
  const requestVersion = ++pendingRequestVersion
  if (!userStore.token) {
    pendingCount.value = 0
    return
  }
  try {
    const role = userStore.userInfo.role
    const type = role === 'counselor' ? 'counselor' : (role === 'admin' ? 'admin' : undefined)
    const count = await getPendingCount(type ? { type } : undefined)
    if (requestVersion === pendingRequestVersion) pendingCount.value = count
  } catch {
    if (requestVersion === pendingRequestVersion) pendingCount.value = 0
  }
}

async function loadUnreadCount() {
  if (userStore.userInfo.role === 'dorm_manager') { unreadCount.value = 0; return }
  if (!userStore.token) {
    unreadCount.value = 0
    return
  }
  try {
    const res = await getUnreadCount()
    unreadCount.value = (res.data && Number(res.data.count)) || 0
  } catch {
    unreadCount.value = 0
  }
}

async function fetchNotifications() {
  if (userStore.userInfo.role === 'dorm_manager') { notifications.value = []; return }
  if (!userStore.token) {
    notifications.value = []
    return
  }
  notifyLoading.value = true
  try {
    const res = await getNotifications({ pageSize: 20 })
    notifications.value = res.data?.list || []
    await loadUnreadCount()
  } catch {
    notifications.value = []
  } finally {
    notifyLoading.value = false
  }
}

function toggleNotifications() {
  notificationsVisible.value = !notificationsVisible.value
  if (notificationsVisible.value) fetchNotifications()
}

async function handleMarkAllRead() {
  try {
    await markAllRead()
    notifications.value = notifications.value.map(function(item) {
      return Object.assign({}, item, { is_read: 1 })
    })
    unreadCount.value = 0
  } catch {
    // 已由全局拦截器处理
  }
}

async function handleNotifyClick(item) {
  try {
    if (!item.is_read) await markRead(item.id)
  } catch {
    // 标记已读失败不阻断跳转
  }
  const link = item.data && (item.data.link || item.data.route)
  if (link) {
    notificationsVisible.value = false
    router.push(link)
    return
  }
  item.is_read = 1
  await loadUnreadCount()
}

function formatNotifyTime(value) { return formatAdminTime(value) }

watch(() => userStore.token, loadPendingCount, { immediate: true })
watch(() => userStore.token, loadUnreadCount, { immediate: true })
watch(() => userStore.userInfo && userStore.userInfo.id, loadUnreadCount)
watch(() => route.fullPath, loadPendingCount)
watch(
  navigationStateKey,
  async () => {
    openGroups.value = ensureActiveGroup(
      loadOpenGroups(window.localStorage, userStore.userInfo),
      navigation.value,
      route.path
    )
    saveOpenGroups(window.localStorage, userStore.userInfo, openGroups.value)
    await syncVisibleMenu({ force: true })
  },
  { immediate: true }
)
watch(
  () => route.path,
  async path => {
    const nextGroups = ensureActiveGroup(openGroups.value, navigation.value, path)
    if (nextGroups.length !== openGroups.value.length) {
      openGroups.value = nextGroups
      saveOpenGroups(window.localStorage, userStore.userInfo, nextGroups)
    }
    await syncVisibleMenu()
  }
)
watch(
  () => isCollapse.value,
  async collapsed => {
    if (!collapsed) await syncVisibleMenu({ force: true })
  }
)
onBeforeUnmount(() => { pendingRequestVersion += 1 })

function handleGroupOpen(groupKey) {
  if (menuSyncDepth > 0) return
  menuSync.markOpen(groupKey)
  if (openGroups.value.includes(groupKey)) return
  openGroups.value = [...openGroups.value, groupKey]
  saveOpenGroups(window.localStorage, userStore.userInfo, openGroups.value)
}

function handleGroupClose(groupKey) {
  if (menuSyncDepth > 0) return
  menuSync.markClosed(groupKey)
  openGroups.value = openGroups.value.filter(key => key !== groupKey)
  saveOpenGroups(window.localStorage, userStore.userInfo, openGroups.value)
}

async function syncVisibleMenu(options = {}) {
  await nextTick()
  if (isCollapse.value || !menuRef.value || !userStore.token || !navigation.value.length) return
  menuSyncDepth += 1
  try {
    menuSync.sync(
      menuRef.value,
      openGroups.value.filter(key => navigation.value.some(group => group.key === key)),
      findActiveGroupKey(navigation.value, route.path),
      options
    )
    await nextTick()
  } finally {
    menuSyncDepth -= 1
  }
}

function goPending() {
  const target = userStore.userInfo.role === 'counselor'
    ? '/reservation/counselor'
    : '/reservation/pending'
  router.push(target)
}

function goQuick(path) {
  quickSearchVisible.value = false
  quickKeyword.value = ''
  router.push(path)
}

function handleCommand(command) {
  if (command === 'logout') {
    userStore.logout()
  } else if (command === 'dashboard') {
    router.push('/dashboard')
  } else if (command === 'app-settings') {
    router.push('/account/app-settings')
  }
}
</script>

<style scoped>
.layout-container {
  height: 100vh;
}

.layout-aside {
  background: linear-gradient(180deg, #103B70 0%, #0B1F35 100%);
  transition: width var(--jy-motion-normal, 260ms) var(--jy-motion-spring, cubic-bezier(0.16, 1, 0.3, 1));
  overflow: hidden;
  box-shadow: 8px 0 34px rgba(9, 35, 66, .18), inset -1px 0 0 rgba(255,255,255,.13);
  position: relative;
  z-index: 20;
}

.layout-aside::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle at 25% 8%, rgba(196, 148, 58, .15), transparent 28%), radial-gradient(circle at 90% 78%, rgba(51, 153, 255, .20), transparent 36%);
}

.logo-container {
  height: 68px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px;
  border-bottom: 1px solid rgba(196, 148, 58, 0.28);
  position: relative;
  z-index: 1;
}

.logo-mark {
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #C4943A;
  color: #fff;
  font-weight: 800;
  animation: jy-pulse-ring 2.8s ease-out infinite;
}

.logo-copy {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.logo-text {
  color: #FFFFFF;
  font-size: 17px;
  font-weight: 800;
  white-space: nowrap;
  letter-spacing: 1px;
}

.logo-subtitle {
  margin-top: 2px;
  color: rgba(255, 255, 255, 0.62);
  font-size: 12px;
  white-space: nowrap;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--jy-motion-fast, 160ms) ease, transform var(--jy-motion-fast, 160ms) ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateX(-6px);
}

.aside-menu {
  border-right: none;
  height: calc(100vh - 68px);
  overflow-y: auto;
  padding: 10px 0 18px;
  position: relative;
  z-index: 1;
}

.aside-menu::-webkit-scrollbar {
  width: 0;
}

.aside-menu :deep(.el-sub-menu__title),
.aside-menu :deep(.el-menu-item) {
  height: 42px;
  line-height: 42px;
  margin: 3px 10px;
  border-radius: 10px;
  transition: background-color var(--jy-motion-fast, 160ms) ease, transform var(--jy-motion-fast, 160ms) ease, color var(--jy-motion-fast, 160ms) ease;
}

.aside-menu :deep(.el-sub-menu__title) {
  color: rgba(255, 255, 255, 0.82) !important;
  font-weight: 700;
}

.aside-menu :deep(.el-sub-menu__title:hover),
.aside-menu :deep(.el-menu-item:hover) {
  background-color: rgba(255, 255, 255, 0.08) !important;
  transform: translateX(3px);
}

.aside-menu :deep(.el-sub-menu .el-menu-item) {
  min-width: 0;
  margin-left: 18px;
  padding-left: 18px !important;
  background: transparent;
}

.aside-menu.el-menu--collapse :deep(.el-sub-menu__title) {
  margin-left: 7px;
  margin-right: 7px;
}

.aside-menu :deep(.el-menu-item.is-active) {
  background: rgba(0, 102, 204, 0.5) !important;
  color: #FFFFFF !important;
  transform: translateX(3px);
}

.aside-menu :deep(.el-menu-item.is-active)::before {
  content: '';
  position: absolute;
  left: 0;
  top: 24%;
  bottom: 24%;
  width: 3px;
  background: #C4943A;
  border-radius: 0 3px 3px 0;
}

.main-container {
  background: linear-gradient(145deg, #edf6f4, #f7f3ee 55%, #ebf5f4);
}

.layout-header {
  background: rgba(255, 255, 255, .74);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border-bottom: 1px solid rgba(255,255,255,.88);
  padding: 0;
  height: 68px;
  box-shadow: 0 8px 28px rgba(43, 99, 109, .07), inset 0 1px 0 #fff;
  z-index: 10;
}

.header-content {
  height: 68px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
}

.header-left,
.header-right,
.user-info {
  display: flex;
  align-items: center;
}

.header-left {
  gap: 14px;
  min-width: 0;
}

.header-right {
  gap: 12px;
  flex-shrink: 0;
}

.collapse-btn {
  font-size: 20px;
  color: var(--jy-text-secondary, #8C8C9A);
  width: 32px;
  height: 32px;
  padding: 0;
  border-radius: 8px;
  transition: background-color var(--jy-motion-fast, 160ms) ease, transform var(--jy-motion-fast, 160ms) ease;
}

.collapse-btn:hover,
.quick-btn:hover {
  color: var(--jy-primary, #0066CC);
  background-color: var(--jy-primary-bg, rgba(0, 102, 204, 0.08));
  transform: translateY(-1px);
}

.notify-btn {
  position: relative;
}

.pending-badge {
  position: absolute;
  right: -5px;
  top: -6px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--jy-danger, #FF4D4F);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 0 0 2px #fff;
}

.route-summary {
  min-width: 0;
}

.breadcrumb {
  margin-bottom: 4px;
  font-size: 12px;
}

.page-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.page-title {
  font-size: 18px;
  font-weight: 800;
  color: var(--jy-text-primary, #1A1A2E);
  white-space: nowrap;
}

.page-subtitle {
  font-size: 12px;
  color: var(--jy-text-secondary, #8C8C9A);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title-slide-enter-active,
.title-slide-leave-active {
  transition: opacity var(--jy-motion-fast, 160ms) ease, transform var(--jy-motion-fast, 160ms) ease;
}

.title-slide-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.title-slide-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.quick-btn {
  border: none;
  background: var(--jy-bg, #F5F6FA);
}

.user-info {
  gap: 8px;
  cursor: pointer;
}

.user-avatar {
  background: #0066CC;
  color: #fff;
  font-weight: 700;
  transition: transform var(--jy-motion-fast, 160ms) ease;
}

.user-info:hover .user-avatar {
  transform: rotate(-6deg) scale(1.05);
}

.user-name {
  font-size: 14px;
  color: var(--jy-text-primary, #1A1A2E);
  font-weight: 600;
}

.layout-main {
  padding: 22px;
  overflow-y: auto;
  background: transparent;
}

.route-fade-enter-active,
.route-fade-leave-active {
  transition: opacity var(--jy-motion-normal, 260ms) var(--jy-motion-ease, ease), transform var(--jy-motion-normal, 260ms) var(--jy-motion-ease, ease), filter var(--jy-motion-normal, 260ms) var(--jy-motion-ease, ease);
}

.route-fade-enter-from {
  opacity: 0;
  transform: translateY(12px) scale(0.992);
  filter: blur(2px);
}

.route-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.998);
  filter: blur(1px);
}

.quick-list {
  margin-top: 14px;
  max-height: 420px;
  overflow-y: auto;
}

.quick-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  cursor: pointer;
  animation: jy-fade-up var(--jy-motion-normal, 260ms) var(--jy-motion-ease, ease) both;
  transition: background-color var(--jy-motion-fast, 160ms) ease, transform var(--jy-motion-fast, 160ms) ease;
}

.quick-item:hover {
  background: var(--jy-primary-bg, rgba(0, 102, 204, 0.08));
  transform: translateX(4px);
}

.quick-title {
  font-weight: 700;
  color: var(--jy-text-primary, #1A1A2E);
}

.quick-description {
  margin-top: 4px;
  font-size: 12px;
  color: var(--jy-text-secondary, #8C8C9A);
}

.notify-panel {
  display: flex;
  flex-direction: column;
  max-height: 420px;
}

.notify-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 6px;
  border-bottom: 1px solid var(--jy-border, #ECECEF);
}

.notify-panel-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--jy-text-primary, #1A1A2E);
}

.notify-list {
  flex: 1;
  overflow-y: auto;
  margin: 0 -4px;
  padding: 0 4px;
}

.notify-item {
  padding: 10px 8px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color var(--jy-motion-fast, 160ms) ease;
}

.notify-item + .notify-item {
  border-top: 1px solid var(--jy-border, #F0F0F3);
}

.notify-item:hover {
  background: var(--jy-primary-bg, rgba(0, 102, 204, 0.08));
}

.notify-item.unread {
  background: rgba(0, 102, 204, 0.06);
}

.notify-item-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--jy-text-primary, #1A1A2E);
  position: relative;
  padding-left: 12px;
}

.notify-item.unread .notify-item-title::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--jy-danger, #FF4D4F);
}

.notify-item-content {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--jy-text-secondary, #8C8C9A);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.notify-item-time {
  margin-top: 4px;
  font-size: 11px;
  color: #B5B5BE;
}
</style>
