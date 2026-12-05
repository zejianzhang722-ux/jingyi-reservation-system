import { reactive } from 'vue'
import { getBranding } from '@/api/branding'

export const branding = reactive({ name: '敬一有约' })

export async function loadBranding() {
  try {
    const response = await getBranding()
    if (response?.data?.name) branding.name = response.data.name
  } catch (_) {
    // 离线时使用随版本发布的名称。
  }
  return branding.name
}
