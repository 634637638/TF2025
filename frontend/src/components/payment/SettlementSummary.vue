<template>
  <section
    v-if="visibleItems.length || remarks !== undefined"
    class="settlement-summary"
    aria-label="打款摘要"
  >
    <div
      v-if="visibleItems.length"
      class="settlement-summary__fields"
      role="region"
      aria-label="打款字段"
      tabindex="0"
    >
      <dl class="settlement-summary__list">
        <div
          v-for="item in visibleItems"
          :key="item.label"
          class="settlement-summary__item"
          :class="{ 'hide-in-capture': item.internal }"
        >
          <dt>{{ item.label }}</dt>
          <dd
            class="settlement-summary__badge"
            :data-tone="item.tone"
          >
            <el-tooltip
              v-if="item.title"
              :content="item.title"
            >
              <span tabindex="0">{{ item.value }}</span>
            </el-tooltip>
            <template v-else>
              {{ item.value }}
            </template>
          </dd>
        </div>
      </dl>
    </div>
    <dl
      v-if="remarks !== undefined"
      class="settlement-summary__remarks"
    >
      <dt>备注</dt>
      <dd>{{ remarks }}</dd>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface SettlementSummaryItem {
  label: string
  value: string
  tone?: 'reference' | 'count' | 'amount' | 'success' | 'danger'
  visible?: boolean
  internal?: boolean
  title?: string
}

const props = defineProps<{
  items: readonly SettlementSummaryItem[]
  remarks?: string
}>()

const visibleItems = computed(() => props.items.filter(item => item.visible !== false))
</script>

<style scoped>
.settlement-summary {
  min-inline-size: 0;
  margin-block-end: var(--tf-space-3);
}

.settlement-summary__fields {
  padding: var(--tf-space-2);
  border: 1px solid var(--tf-color-border-element);
  border-radius: var(--tf-radius-panel);
  background: var(--tf-color-surface-cool-alt);
}

.settlement-summary__list {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-rows: 1fr;
  gap: var(--tf-space-2);
  margin: 0;
}

.settlement-summary__list:has(> :nth-child(7)) {
  grid-auto-flow: row;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.settlement-summary__list:has(> :nth-child(9)) {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

.settlement-summary__list:has(> :nth-child(11)) {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.settlement-summary__item,
.settlement-summary__remarks {
  display: flex;
  align-items: center;
  gap: var(--tf-space-1);
  padding: var(--tf-space-1) var(--tf-space-2);
  border-radius: var(--tf-radius-card);
  background: var(--tf-color-slate-100);
}

.settlement-summary__item {
  min-inline-size: 0;
  justify-content: center;
  flex-wrap: wrap;
}

.settlement-summary dt {
  flex: none;
  color: var(--tf-color-slate-600);
  font-size: var(--tf-type-scale-13);
  font-weight: 700;
  white-space: nowrap;
}

.settlement-summary dd {
  min-inline-size: 0;
  margin: 0;
}

.settlement-summary__badge {
  padding: var(--tf-space-1) var(--tf-space-2);
  border-radius: var(--tf-radius-full);
  background: var(--badge-bg, var(--tf-status-neutral-bg));
  color: var(--badge-color, var(--tf-status-neutral-color));
  font-size: var(--tf-type-scale-15);
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: anywhere;
  text-align: end;
}

.settlement-summary__badge[data-tone='reference'] {
  --badge-bg: var(--tf-status-primary-bg);
  --badge-color: var(--tf-status-primary-color);
}

.settlement-summary__badge[data-tone='count'] {
  --badge-bg: var(--tf-status-info-bg);
  --badge-color: var(--tf-status-info-color);
}

.settlement-summary__badge[data-tone='amount'] {
  --badge-bg: var(--tf-status-repair-bg);
  --badge-color: var(--tf-status-repair-color);
}

.settlement-summary__badge[data-tone='success'] {
  --badge-bg: var(--tf-status-success-bg);
  --badge-color: var(--tf-status-success-color);
}

.settlement-summary__badge[data-tone='danger'] {
  --badge-bg: var(--tf-status-danger-bg);
  --badge-color: var(--tf-status-danger-color);
}

.settlement-summary__remarks {
  align-items: flex-start;
  margin: var(--tf-space-2) 0 0;
}

.settlement-summary__remarks dd {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.settlement-summary--image .settlement-summary__fields {
  min-inline-size: max-content;
}

.settlement-summary--image .settlement-summary__item {
  flex-wrap: nowrap;
  white-space: nowrap;
}

@media (max-width: 767px) {
  .settlement-summary:not(.settlement-summary--image) .settlement-summary__list {
    grid-auto-flow: row;
    grid-auto-rows: auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .settlement-summary:not(.settlement-summary--image) .settlement-summary__item {
    justify-content: space-between;
  }

  .settlement-summary:not(.settlement-summary--image) .settlement-summary__badge {
    margin-inline-start: auto;
  }
}
</style>
