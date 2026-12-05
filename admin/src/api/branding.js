import request from '@/utils/request'

export const getBranding = () => request.get('/app-info')
export const saveBranding = (name) => request.put('/app-info', { name })
