<!--
  H5MobileLayout - H5移动端商城布局组件
  功能：统一的移动端页面布局，包含顶部导航和底部菜单
-->
<template>
  <div
    class="mobile-layout"
    :class="{ 'has-bottom-nav': showBottomNav }"
  >
    <!-- 顶部导航栏 -->
    <div
      v-if="showHeader"
      class="mobile-header"
    >
      <div
        class="header-left"
        @click="handleBack"
      >
        <i
          v-if="showBack"
          class="fas fa-arrow-left"
        />
      </div>
      <div class="header-title">
        {{ pageTitle }}
      </div>
      <div class="header-right">
        <slot name="header-actions">
          <ShopShareButton
            :key="route.fullPath"
            class="tf-button--h5-header"
            :to="shareCurrentPage ? route.fullPath : { name: 'MobileHome' }"
            :share-title="shareCurrentPage ? pageTitle : shopConfig.shop_name || '商城'"
          />
        </slot>
      </div>
    </div>

    <!-- 页面内容 -->
    <div
      class="mobile-content"
      :class="{ 'with-header': showHeader, 'with-bottom-nav': showBottomNav }"
    >
      <router-view v-slot="{ Component }">
        <KeepAlive
          v-if="keepBrowsing"
          :max="2"
        >
          <component
            :is="Component"
            v-if="isCatalog && Component"
            :key="route.name"
          />
        </KeepAlive>
        <component
          :is="Component"
          v-if="!isCatalog && Component"
          :key="route.fullPath"
        />
      </router-view>
    </div>

    <!-- 底部导航栏 -->
    <div
      v-if="showBottomNav"
      class="bottom-nav"
    >
      <div
        class="nav-item"
        :class="{ active: route.path === '/m' }"
        @click="navigateTo('/m')"
      >
        <i class="fas fa-home" />
        <span>首页</span>
      </div>
      <div
        class="nav-item"
        :class="{ active: route.path.includes('/products') }"
        @click="navigateTo('/m/products')"
      >
        <i class="fas fa-th-large" />
        <span>商品</span>
      </div>
      <div
        class="nav-item"
        :class="{ active: route.path === '/m/cart' }"
        @click="navigateTo('/m/cart')"
      >
        <i class="fas fa-shopping-cart" />
        <span>购物车</span>
        <span
          v-if="cartCount > 0"
          class="badge"
        >{{ cartCount > 99 ? '99+' : cartCount }}</span>
      </div>
      <div
        class="nav-item"
        :class="{ active: route.path.includes('/my') }"
        @click="navigateTo('/m/my')"
      >
        <i class="fas fa-user" />
        <span>我的</span>
      </div>
    </div>

    <!-- 悬浮客服按钮 -->
    <div
      v-if="showFloatingService"
      class="floating-service"
      @click="showServiceDialog"
    >
      <div class="service-icon">
        <i class="fas fa-headset" />
      </div>
      <span class="service-text">客服</span>
    </div>

    <!-- 客服信息弹窗 -->
    <MobileDialog
      v-model="serviceVisible"
      title="联系客服"
      width="400px"
      dialog-class="service-dialog-custom"
      :show-default-footer="false"
    >
      <div
        v-if="shopConfig.shop_phone || shopConfig.wechat_id"
        class="service-info"
        :class="{ 'service-info--paired': shopConfig.shop_phone && shopConfig.wechat_id }"
      >
        <el-button
          v-if="shopConfig.shop_phone"
          tag="a"
          class="tf-button--service-card"
          :href="`tel:${shopConfig.shop_phone}`"
        >
          <span
            class="service-icon phone-icon"
            aria-hidden="true"
          ><i class="fas fa-phone" /></span>
          <span class="service-content">
            <span class="service-label">{{ shopConfig.wechat_id ? '拨打' : '客服电话' }}</span>
            <strong class="service-value">{{ formatPhone(shopConfig.shop_phone, '-') }}</strong>
          </span>
        </el-button>
        <el-button
          v-if="shopConfig.wechat_id"
          native-type="button"
          class="tf-button--service-card"
          @click="copyWechat"
        >
          <span
            class="service-icon wechat-icon"
            aria-hidden="true"
          ><i class="fab fa-weixin" /></span>
          <span class="service-content">
            <span class="service-label">{{ shopConfig.shop_phone ? '加微信' : '微信号' }}</span>
            <strong class="service-value">{{ shopConfig.wechat_id }}</strong>
          </span>
        </el-button>
      </div>
      <div
        v-else
        class="no-service"
      >
        <i class="fas fa-info-circle" />
        <p>暂无客服联系方式</p>
      </div>
    </MobileDialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { getPublicConfig, type ShopConfig } from '@/api/shop-public'
import { formatPhone } from '@/utils/format'
import { useCart } from '@/composables'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { storage } from '@/services/storage'
import { H5_SESSION_EXPIRED_EVENT } from '@/utils/auth-session'
import { logger } from '@/utils/logger'
import { useNotification } from '@/composables/useNotification'
import ShopShareButton from './components/ShopShareButton.vue'
const globalNotifications = useNotification()

const route = useRoute()
const router = useRouter()

// 商城配置
const shopConfig = ref<Partial<ShopConfig>>({})

// 购物车数量
const { cartCount, refreshCart, syncCartCount } = useCart()

// 客服弹窗
const serviceVisible = ref(false)

// 是否显示悬浮客服按钮
const showFloatingService = computed(() => {
  // 在所有H5页面都显示，除了结账和订单成功页面
  const hideRoutes = ['/m/checkout', '/m/order/success']
  return !hideRoutes.some(path => route.path.startsWith(path))
})

// 是否显示顶部导航
const showHeader = computed(() => {
  const hideHeaderRoutes = ['/m']
  return !hideHeaderRoutes.includes(route.path)
})

// 是否显示返回按钮
const showBack = computed(() => {
  return route.path !== '/m'
})

const shareCurrentPage = computed(() => {
  return route.name === 'MobileProducts' || route.name === 'MobileProductDetail' ||
    route.name === 'MobileAggregatedProduct' ||
    route.name === 'MobileAggregatedProductQuery'
})

// 是否显示底部导航
const showBottomNav = computed(() => {
  const hideBottomNavRoutes = ['/m/checkout', '/m/order/success']
  return !hideBottomNavRoutes.some(path => route.path.startsWith(path))
})

// 仅保留浏览页。结算、订单及账号切换离开浏览流程，返回时重新读取库存。
const isCatalog = computed(() => route.name === 'MobileHome' || route.name === 'MobileProducts')
const keepBrowsing = computed(() => isCatalog.value || route.name === 'MobileCart' ||
  route.path === '/m/product' || route.path.startsWith('/m/product/'))

// 页面标题
const pageTitle = computed(() => {
  return typeof route.meta.title === 'string' ? route.meta.title : (shareCurrentPage.value ? '商品详情' : '商城')
})

// 返回上一页
const handleBack = () => {
  if (window.history.length > 1) {
    router.back()
  } else {
    router.push('/m')
  }
}

// 安全导航方法，避免重复导航警告
const navigateTo = (path: string) => {
  if (route.path !== path) {
    router.push(path)
  }
}

// 获取商城配置
const loadConfig = async () => {
  try {
    const config = await getPublicConfig()
    shopConfig.value = config
    // 设置页面标题
    if (config && config.shop_name) {
      document.title = config.shop_name
    }
  } catch (error) {
    logger.error('获取商城配置失败:', error)
  }
}

// 显示客服弹窗
const showServiceDialog = () => {
  serviceVisible.value = true
}

// 复制微信号
const copyWechat = () => {
  if (shopConfig.value.wechat_id) {
    // 复制微信号到剪贴板
    if (navigator.clipboard) {
      navigator.clipboard.writeText(shopConfig.value.wechat_id).then(() => {
        globalNotifications.success('微信号已复制，正在打开微信...')
        // 延迟跳转，让用户看到提示
        setTimeout(() => {
          window.location.href = `weixin://dl/chat?${shopConfig.value.wechat_id}`
        }, 1000)
      }).catch(() => {
        globalNotifications.info(`请添加微信号: ${shopConfig.value.wechat_id}`)
      })
    } else {
      globalNotifications.info(`请添加微信号: ${shopConfig.value.wechat_id}`)
    }
  }
}

const handleCartStorageChange = (event: StorageEvent) => {
  if (event.key === H5_STORAGE_KEYS.CART_COUNT || event.key === H5_STORAGE_KEYS.CART_ID) syncCartCount()
}

const handleSessionExpired = () => {
  if (route.name === 'MobileLogin' || route.name === 'MobileRegister') return

  globalNotifications.warning('商城登录已失效，请重新登录')
  void router.replace({ name: 'MobileLogin', query: { redirect: route.fullPath } })
}

onMounted(() => {
  loadConfig()
  syncCartCount()
  if (route.name !== 'MobileCart' && storage.getH5CartId()) void refreshCart()

  // 监听购物车变化
  window.addEventListener('storage', handleCartStorageChange)
  window.addEventListener(H5_SESSION_EXPIRED_EVENT, handleSessionExpired)
})

onUnmounted(() => {
  window.removeEventListener('storage', handleCartStorageChange)
  window.removeEventListener(H5_SESSION_EXPIRED_EVENT, handleSessionExpired)
})

// 暴露方法供子组件调用
defineExpose({
  updateCartCount: syncCartCount
})
</script>

<style scoped lang="scss" src="./styles/h5-mobile-view/shell.scss"></style>
<style scoped lang="scss" src="./styles/h5-mobile-view/service-and-navigation.scss"></style>
