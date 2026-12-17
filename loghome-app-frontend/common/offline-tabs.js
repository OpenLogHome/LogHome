import { connection } from '@/lib/connectivity.js'

export const OFFLINE_SHELF_TAB = '/pages/bookcase/shelf'

export function offlineTabsEnabled() {
	return connection.status === 'offline'
}

export function openBookshelf() {
	if (offlineTabsEnabled()) return uni.switchTab({ url: OFFLINE_SHELF_TAB })
	return uni.navigateTo({ url: '/pages/bookcase/index' })
}
