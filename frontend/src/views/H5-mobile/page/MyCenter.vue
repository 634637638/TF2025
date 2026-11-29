<!--
  MyCenter - H5我的中心页面
  功能：显示用户信息、订单记录、客服等
-->
<template>
  <div class="my-center-page">
    <!-- 用户信息卡片 -->
    <div class="user-card">
      <div class="user-avatar">
        <img
          v-if="user && user.avatar"
          :src="formatImageUrl(user.avatar)"
          :alt="user.name"
        >
        <i
          v-else
          class="fas fa-user-circle"
        />
      </div>
      <div class="user-info">
        <div
          v-if="user"
          class="user-details-row"
        >
          <span class="user-name">{{ user.name }}</span>
          <span class="user-phone">{{ formatPhone(user.phone) }}</span>
          <span
            v-if="user.member_number"
            class="member-number"
          >会员号: {{ user.member_number }}</span>
        </div>
        <h2
          v-else
          class="user-title"
        >
          欢迎来到商城
        </h2>
        <p
          v-if="!user"
          class="user-desc"
        >
          登录后查看您的订单和账户信息
        </p>
      </div>
      <el-button
        v-if="user"
        link
        class="logout-btn"
        @click="handleLogout"
      >
        <i class="fas fa-sign-out-alt" />
      </el-button>
    </div>

    <!-- 功能网格 -->
    <div class="function-grid">
      <!-- 我的订单 -->
      <div
        class="grid-item"
        @click="navigateTo('/m/order-query')"
      >
        <div class="grid-icon bg-orange">
          <i class="fas fa-receipt" />
        </div>
        <span class="grid-label">我的订单</span>
      </div>

      <!-- 待支付 -->
      <div
        class="grid-item"
        @click="navigateTo('/m/order-query')"
      >
        <div class="grid-icon bg-blue">
          <i class="fas fa-clock" />
        </div>
        <span class="grid-label">待支付</span>
      </div>

      <!-- 已发货 -->
      <div
        class="grid-item"
        @click="navigateTo('/m/order-query')"
      >
        <div class="grid-icon bg-green">
          <i class="fas fa-shipping-fast" />
        </div>
        <span class="grid-label">已发货</span>
      </div>

      <!-- 已完成 -->
      <div
        class="grid-item"
        @click="navigateTo('/m/order-query')"
      >
        <div class="grid-icon bg-gray">
          <i class="fas fa-check-circle" />
        </div>
        <span class="grid-label">已完成</span>
      </div>

      <!-- 购买记录（登录后显示） -->
      <div
        v-if="user"
        class="grid-item"
        @click="showPurchaseRecords"
      >
        <div class="grid-icon bg-deep-orange">
          <i class="fas fa-history" />
        </div>
        <span class="grid-label">购买记录</span>
      </div>

      <!-- 个人资料（登录后显示） -->
      <div
        v-if="user"
        class="grid-item"
        @click="showProfileEdit"
      >
        <div class="grid-icon bg-purple">
          <i class="fas fa-user-edit" />
        </div>
        <span class="grid-label">个人资料</span>
      </div>

      <!-- 店铺信息 -->
      <div
        class="grid-item"
        @click="showShopInfo"
      >
        <div class="grid-icon bg-blue">
          <i class="fas fa-store" />
        </div>
        <span class="grid-label">店铺信息</span>
      </div>

      <!-- 返回首页 -->
      <div
        class="grid-item"
        @click="goHome"
      >
        <div class="grid-icon bg-blue-grey">
          <i class="fas fa-home" />
        </div>
        <span class="grid-label">返回首页</span>
      </div>
    </div>

    <!-- 登录/注册按钮区域（未登录时显示） -->
    <div
      v-if="!user"
      class="auth-buttons-row"
    >
      <el-button
        native-type="button"
        class="auth-btn login-btn tf-button--h5-action tf-button--h5-action-primary"
        @click="goToLogin"
      >
        <i class="fas fa-sign-in-alt" />
        <span>登录</span>
      </el-button>
      <el-button
        native-type="button"
        class="auth-btn register-btn tf-button--h5-action tf-button--h5-action-primary"
        @click="goToRegister"
      >
        <i class="fas fa-user-plus" />
        <span>注册</span>
      </el-button>
    </div>

    <!-- 店铺信息弹窗 -->
    <MobileDialog
      v-model="shopVisible"
      title="店铺信息"
      width="320px"
      dialog-class="my-center-shop-dialog"
      :show-default-footer="false"
    >
      <div class="shop-info">
        <div
          v-if="shopConfig.shop_name"
          class="info-row"
        >
          <span class="label">店铺名称</span>
          <span class="value">{{ shopConfig.shop_name }}</span>
        </div>
        <div
          v-if="shopConfig.shop_address"
          class="info-row"
        >
          <span class="label">店铺地址</span>
          <span class="value">{{ shopConfig.shop_address }}</span>
        </div>
        <div
          v-if="shopConfig.shop_phone"
          class="info-row"
        >
          <span class="label">联系电话</span>
          <a
            :href="`tel:${shopConfig.shop_phone}`"
            class="value phone-value"
          >
            {{ shopConfig.shop_phone }}
          </a>
        </div>
        <div
          v-if="shopConfig.shop_hours"
          class="info-row"
        >
          <span class="label">营业时间</span>
          <span class="value">{{ shopConfig.shop_hours }}</span>
        </div>
      </div>
    </MobileDialog>

    <!-- 购买记录弹窗 -->
    <MobileDialog
      v-model="purchaseVisible"
      title="购买记录"
      dialog-class="my-center-purchase-dialog"
      :show-default-footer="false"
      @close="purchaseRequests.cancelLatest"
    >
      <div class="purchase-records">
        <SectionLoading
          v-if="loadingPurchase && !purchaseRecords.length"
          text="正在读取购买记录..."
        />

        <div
          v-else-if="purchaseRecords.length > 0"
          class="records-list"
        >
          <article
            v-for="record in purchaseRecords"
            :key="record.id"
            class="record-item"
          >
            <div class="record-header">
              <span class="invoice-number">{{ record.invoice_number || '-' }}</span>
              <span
                v-if="record.sale_time"
                class="sale-date"
              >{{ formatDate(record.sale_time) }}</span>
            </div>
            <div class="record-content">
              <h3 class="product-name">
                {{ record.product_name || '-' }}
              </h3>
              <span class="price">{{ formatSalePrice(record.sale_price) }}</span>
            </div>
            <div
              v-if="record.imei || record.store_name || record.payment_method"
              class="record-purchase-info"
            >
              <div class="record-details">
                <span
                  v-if="record.store_name"
                  class="store"
                >{{ record.store_name }}</span>
                <span v-if="record.imei">IMEI {{ record.imei }}</span>
              </div>
              <el-tag
                v-if="record.payment_method"
                type="primary"
                class="tf-tag--compact"
              >
                <PaymentMethodText :value="record.payment_method" />
              </el-tag>
            </div>
          </article>
        </div>
        <DataEmptyState
          v-else-if="!purchaseError"
          description="暂无购买记录"
        />
        <DataEmptyState
          v-if="purchaseError"
          state="error"
          size="compact"
          :description="purchaseError"
          action-text="重试"
          @action="loadMorePurchaseRecords"
        />
        <div
          v-else-if="loadingPurchase && purchaseRecords.length"
          class="flex justify-center pt-2"
          role="status"
        >
          <InlineLoading text="正在读取更多购买记录..." />
        </div>
        <div
          v-else-if="purchaseVisible && hasMorePurchaseRecords && !loadingPurchase"
          ref="purchaseScrollEnd"
          class="purchase-scroll-end"
          aria-hidden="true"
        />
      </div>
    </MobileDialog>

    <!-- 个人资料编辑弹窗 -->
    <MobileDialog
      v-model="profileVisible"
      title="个人资料"
      dialog-class="my-center-profile-dialog crud-dialog-sm"
      :show-default-footer="false"
      :close-on-click-modal="false"
    >
      <el-form
        ref="profileFormRef"
        class="tf-form-layout tf-form-grid"
        :model="profileForm"
        :rules="profileFormRules"
        label-position="top"
        size="default"
      >
        <el-form-item
          label="用户姓名"
          prop="name"
        >
          <el-input
            v-model="profileForm.name"
            placeholder="请输入用户姓名"
            @input="handleProfileNameInput"
          />
        </el-form-item>
        <el-form-item
          label="联系电话"
          prop="phone"
        >
          <el-input
            :model-value="profileForm.phone"
            disabled
          />
        </el-form-item>
        <el-form-item
          class="tf-form-field--wide"
          label="性别"
          prop="gender"
        >
          <el-radio-group
            v-model="profileForm.gender"
            class="tf-state-selector"
          >
            <el-radio value="male">
              男
            </el-radio>
            <el-radio value="female">
              女
            </el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item
          label="微信号"
          prop="wechat"
        >
          <el-input
            v-model="profileForm.wechat"
            maxlength="50"
            clearable
            placeholder="请输入微信号"
          />
        </el-form-item>
        <el-form-item
          label="QQ号"
          prop="qq"
        >
          <el-input
            v-model="profileForm.qq"
            maxlength="15"
            clearable
            placeholder="请输入QQ号"
          />
        </el-form-item>
        <el-form-item
          class="tf-form-field--wide"
          label="身份证号"
          prop="idCard"
        >
          <el-input
            v-model="profileForm.idCard"
            placeholder="请输入身份证号（选填）"
            maxlength="18"
            @input="handleProfileIdCardInput"
          />
          <div class="form-tip">
            身份证号用于实名认证，选填
          </div>
        </el-form-item>
        <el-form-item
          class="tf-form-field--wide"
          label="Apple ID"
          prop="appleId"
        >
          <el-input
            v-model="profileForm.appleId"
            placeholder="请输入Apple ID（选填）"
            @input="handleProfileAppleIdInput"
          />
          <div class="form-tip">
            Apple ID支持手机号或邮箱，选填
          </div>
        </el-form-item>
        <el-form-item
          v-if="profileAddressReady"
          class="tf-form-field--wide"
          label="所在地区"
        >
          <CitySelector
            v-model="profileRegion"
            region-scope="shop"
            show-district
            show-town
            show-village
            @change="profileRegionChanged = true"
          />
        </el-form-item>
        <el-form-item
          class="tf-form-field--wide"
          label="详细地址"
          prop="address"
        >
          <el-input
            v-model="profileForm.address"
            class="tf-textarea"
            type="textarea"
            placeholder="请输入门牌号等详细地址"
            :maxlength="profileAddressLimit"
            :rows="2"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <div class="tf-dialog-actions">
          <el-button
            type="default"
            class="flex-1"
            @click="profileVisible = false"
          >
            取消
          </el-button>
          <el-button
            type="primary"
            class="flex-1"
            :loading="savingProfile"
            @click="saveProfile"
          >
            保存
          </el-button>
        </div>
      </template>
    </MobileDialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useIntersectionObserver } from '@vueuse/core'
import { useRouter } from 'vue-router'
import { FormInstance } from 'element-plus'
import { useLatestRequest, ValidationRules } from '@/composables'
import { getPublicConfig, type ShopConfig } from '@/api/shop-public'
import { getRequestErrorMessage, getRequestErrorStatus } from '@/utils/api-response'
import { userManager, getUserSales, logout as authLogout, updateProfile, getUserProfile, type AuthUser, type H5CustomerProfile, type H5CustomerSale } from '@/api/auth'
import CitySelector from '@/components/CitySelector.vue'
import PaymentMethodText from '@/components/payment/PaymentMethodText.vue'
import { joinCustomerAddress, normalizeRegion, splitCustomerAddress, type RegionSelection } from '@/services/region-options'
import { storage } from '@/services/storage'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { normalizeAppleId, normalizeIdCard, normalizePersonName } from '@/utils/security'
import { formatAmount, formatDate as formatGlobalDate, formatImageUrl } from '@/utils/format'
import { logger } from '@/utils/logger'
import SectionLoading from '@/components/SectionLoading.vue'
import InlineLoading from '@/components/InlineLoading.vue'
import { useNotification } from '@/composables/useNotification'
const globalNotifications = useNotification()

const router = useRouter()
const { confirm } = useNotification()
const shopConfig = ref<Partial<ShopConfig>>({})
const shopVisible = ref(false)
const purchaseVisible = ref(false)
const profileVisible = ref(false)
const loadingPurchase = ref(false)
const purchaseError = ref('')
const purchaseScrollEnd = ref<HTMLElement | null>(null)
const purchaseRequests = useLatestRequest()
const savingProfile = ref(false)
const purchaseRecords = ref<H5CustomerSale[]>([])
const purchasePage = ref(1)
const purchasePageSize = 20
const hasMorePurchaseRecords = ref(false)
const currentUser = ref<AuthUser | null>(userManager.getUser())

// 个人资料表单
const profileFormRef = ref<FormInstance>()
const loadingProfile = ref(false)
const profileRegion = ref<RegionSelection>({ province: '', city: '', district: '' })
const profileRegionChanged = ref(false)
const loadedProfile = ref<H5CustomerProfile>()
const profileForm = ref({
  name: '',
  phone: '',
  gender: '' as '' | 'male' | 'female',
  wechat: '',
  qq: '',
  idCard: '',
  appleId: '',
  address: ''
})
const profileAddressReady = computed(() => loadedProfile.value?.address_levels_ready === true)
const legacyAddressDistrict = computed(() => {
  if (!profileAddressReady.value || loadedProfile.value?.region_version || profileRegionChanged.value) return ''
  return splitCustomerAddress(profileRegion.value, loadedProfile.value?.address || '').district
})
const profileAddressLimit = computed(() => 200 - (legacyAddressDistrict.value ? legacyAddressDistrict.value.length + 1 : 0))

// 个人资料表单验证规则
const profileFormRules = {
  name: [ValidationRules.required('请输入用户姓名'), ValidationRules.personName(50), ValidationRules.minLength(2, '用户姓名至少2个字符')],
  idCard: [ValidationRules.idCard()],
  appleId: [ValidationRules.appleAccount()]
}

// 当前用户
const user = computed<AuthUser | null>(() => currentUser.value)

// 加载配置
const loadConfig = async () => {
  try {
    const response = await getPublicConfig()
    shopConfig.value = response
  } catch (error) {
    logger.error('获取配置失败:', error)
  }
}

// 导航
const navigateTo = (path: string) => {
  router.push(path)
}

// 前往登录
const goToLogin = () => {
  router.push({
    path: '/m/login',
    query: { redirect: '/m/my' }
  })
}

// 前往注册
const goToRegister = () => {
  router.push('/m/register')
}

// 登出
const handleLogout = async () => {
  if (!await confirm('确定要退出登录吗？', '提示', {
    confirmButtonText: '确定',
    cancelButtonText: '取消',
    type: 'warning'
  })) return

  try {
    await authLogout()
    userManager.clearAuth()
    currentUser.value = null

    globalNotifications.success('已退出登录')
  } catch (error) {
    logger.error('登出失败:', error)
    globalNotifications.error('登出失败')
  }
}

// 格式化手机号
const formatPhone = (phone: string) => {
  if (!phone) return ''
  return phone.replace(/(\d{3})(\d{4})(\d{4})/, '$1****$3')
}

const normalizeProfileForm = () => {
  profileForm.value.name = normalizePersonName(profileForm.value.name, 50)
  profileForm.value.idCard = normalizeIdCard(profileForm.value.idCard)
  profileForm.value.appleId = normalizeAppleId(profileForm.value.appleId)
}

const handleProfileNameInput = (value: string) => {
  profileForm.value.name = normalizePersonName(value, 50)
}

const handleProfileIdCardInput = (value: string) => {
  profileForm.value.idCard = normalizeIdCard(value)
}

const handleProfileAppleIdInput = (value: string) => {
  profileForm.value.appleId = normalizeAppleId(value)
}

// 格式化日期
const formatDate = (date: string | null) => {
  if (!date) return ''
  return formatGlobalDate(date)
}

const formatSalePrice = (price: number | null) => (
  price === null || price === undefined || !Number.isFinite(price) ? '-' : `¥${formatAmount(price)}`
)

// 显示店铺信息
const showShopInfo = () => {
  shopVisible.value = true
}

// 返回首页
const goHome = () => {
  router.push('/m')
}

const showPurchaseRecords = () => {
  purchaseRecords.value = []
  purchasePage.value = 1
  hasMorePurchaseRecords.value = false
  loadingPurchase.value = false
  purchaseVisible.value = true
  void loadMorePurchaseRecords()
}

const loadMorePurchaseRecords = async () => {
  if (!purchaseVisible.value || loadingPurchase.value || (purchasePage.value > 1 && !hasMorePurchaseRecords.value)) return

  const request = purchaseRequests.nextRequest()
  loadingPurchase.value = true
  purchaseError.value = ''
  try {
    const result = await getUserSales({ page: purchasePage.value, page_size: purchasePageSize }, request.signal)
    if (!request.isLatest()) return
    purchaseRecords.value.push(...result.data)
    purchasePage.value += 1
    hasMorePurchaseRecords.value = result.has_next && result.data.length > 0
  } catch (error: unknown) {
    if (!request.isLatest() || purchaseRequests.isCanceledError(error) || getRequestErrorStatus(error) === 401) return
    logger.error('获取购买记录失败:', error)
    purchaseError.value = getRequestErrorMessage(error, '获取购买记录失败')
  } finally {
    if (request.isLatest()) loadingPurchase.value = false
  }
}

useIntersectionObserver(purchaseScrollEnd, entries => {
  if (entries.some(entry => entry.isIntersecting && entry.target === purchaseScrollEnd.value)) {
    void loadMorePurchaseRecords()
  }
})

// 显示个人资料编辑
const showProfileEdit = async () => {
  if (!user.value || loadingProfile.value) return
  loadingProfile.value = true

  try {
    const profile = await getUserProfile()
    loadedProfile.value = profile
    profileRegionChanged.value = false
    const region = normalizeRegion({
      province: profile.province || '',
      city: profile.city || '',
      district: profile.district || '',
      town: profile.town || '',
      village: profile.village || ''
    })
    const address = profile.address || ''
    const legacy = profile.address_levels_ready && !profile.region_version
      ? splitCustomerAddress(region, address)
      : null
    profileRegion.value = { ...region, district: region.district || legacy?.district || '' }
    profileForm.value = {
      name: normalizePersonName(profile.name, 50),
      phone: profile.phone,
      gender: profile.gender === 'male' || profile.gender === 'female' ? profile.gender : '',
      wechat: profile.wechat || '',
      qq: profile.qq || '',
      idCard: normalizeIdCard(profile.id_card || ''),
      appleId: normalizeAppleId(profile.apple_id || ''),
      address: legacy?.detail ?? address
    }
    profileVisible.value = true
  } catch (error: unknown) {
    if (getRequestErrorStatus(error) === 401) return
    logger.error('获取用户资料失败:', error)
    globalNotifications.error(getRequestErrorMessage(error, '获取用户资料失败'))
  } finally {
    loadingProfile.value = false
  }
}

const saveProfile = async () => {
  if (savingProfile.value || !profileFormRef.value || !loadedProfile.value) return

  savingProfile.value = true
  try {
    normalizeProfileForm()
    const valid = await profileFormRef.value.validate().catch(() => false)
    if (!valid) return

    const { name, gender, wechat, qq, idCard, appleId, address } = profileForm.value
    const previous = loadedProfile.value
    const detail = joinCustomerAddress(legacyAddressDistrict.value, address)
    const response = await updateProfile({
      name,
      ...((gender || null) !== (previous.gender === 'other' ? null : previous.gender) ? { gender: gender || null } : {}),
      ...(wechat !== (previous.wechat || '') ? { wechat } : {}),
      ...(qq !== (previous.qq || '') ? { qq } : {}),
      ...(idCard !== normalizeIdCard(previous.id_card || '') ? { id_card: idCard } : {}),
      ...(appleId !== normalizeAppleId(previous.apple_id || '') ? { apple_id: appleId } : {}),
      ...(profileRegionChanged.value || detail !== (previous.address || '') ? { address: detail } : {}),
      ...(profileRegionChanged.value ? profileRegion.value : {})
    })

    const account = {
      id: response.id,
      name: response.name,
      phone: response.phone,
      avatar: response.avatar ?? user.value?.avatar,
      member_number: response.member_number ?? user.value?.member_number
    }
    userManager.setUser(account)
    currentUser.value = account
    storage.remove(H5_STORAGE_KEYS.DEFAULT_ADDRESS, 'session')
    globalNotifications.success('个人资料保存成功')
    profileVisible.value = false
  } catch (error: unknown) {
    if (getRequestErrorStatus(error) === 401) return
    logger.error('保存个人资料失败:', error)
    globalNotifications.error(getRequestErrorMessage(error, '保存个人资料失败'))
  } finally {
    savingProfile.value = false
  }
}

onMounted(() => {
  loadConfig()
})
</script>

<style scoped lang="scss" src="./styles/my-center/account.scss"></style>
<style scoped lang="scss" src="./styles/my-center/functions.scss"></style>
<style scoped lang="scss" src="./styles/my-center/records.scss"></style>
