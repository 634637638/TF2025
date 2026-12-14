<template>
  <span
    class="inline-loading"
    :class="[`inline-loading--${size}`, `inline-loading--${variant}`]"
  >
    <span
      class="inline-loading__spinner"
      aria-hidden="true"
    />
    <span
      v-if="text"
      class="inline-loading__text"
      :title="text"
    >{{ text }}</span>
  </span>
</template>

<script setup lang="ts">
interface Props {
  text?: string
  size?: 'small' | 'medium' | 'large'
  variant?: 'default' | 'inherit'
}

withDefaults(defineProps<Props>(), {
  text: '',
  size: 'medium',
  variant: 'default'
})
</script>

<style scoped>
.inline-loading {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  max-width: 100%;
  gap: var(--tf-loading-gap);
  color: var(--tf-loading-color, var(--tf-color-blue-600));
  font-size: var(--tf-loading-font-size);
  font-weight: 600;
  letter-spacing: 0;
  vertical-align: middle;
}

.inline-loading--inherit {
  color: currentColor;
}

.inline-loading__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.inline-loading__spinner {
  flex: 0 0 auto;
  width: var(--tf-loading-spinner-medium);
  height: var(--tf-loading-spinner-medium);
  border-radius: 50%;
  border: var(--tf-loading-spinner-stroke) solid var(--tf-loading-ring-track, rgba(37, 99, 235, 0.18));
  border-top-color: var(--tf-loading-ring-primary, var(--tf-color-blue-600));
  border-right-color: var(--tf-loading-ring-secondary, var(--tf-color-sky-400));
  box-sizing: border-box;
  animation: tf-loading-spin var(--tf-loading-speed, 0.72s) linear infinite;
}

.inline-loading--inherit .inline-loading__spinner {
  border-color: color-mix(in srgb, currentColor 18%, transparent);
  border-top-color: currentColor;
  border-right-color: currentColor;
}

.inline-loading--small .inline-loading__spinner {
  width: var(--tf-loading-spinner-small);
  height: var(--tf-loading-spinner-small);
}

.inline-loading--large .inline-loading__spinner {
  width: var(--tf-loading-spinner-large);
  height: var(--tf-loading-spinner-large);
}

@media (max-width: 767px) {
  .inline-loading__text {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

@keyframes tf-loading-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
