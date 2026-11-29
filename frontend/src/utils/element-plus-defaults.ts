import { ElDatePicker } from 'element-plus'

export const mobileFormDatePickerProps = {
  placement: 'top-start',
  fallbackPlacements: ['bottom-start'],
  popperClass: 'tf2025-form-popper',
  popperOptions: {
    modifiers: [
      { name: 'preventOverflow', options: { altAxis: true, tether: false } }
    ]
  }
} satisfies Pick<InstanceType<typeof ElDatePicker>['$props'], 'placement' | 'fallbackPlacements' | 'popperClass' | 'popperOptions'>

interface DatePickerPropDefaults {
  placement?: { default?: unknown }
  fallbackPlacements?: { default?: unknown }
}

const hasDatePickerProps = (value: unknown): value is { props: DatePickerPropDefaults } => {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null || !('props' in value)) {
    return false
  }
  return typeof value.props === 'object' && value.props !== null
}

/**
 * Default date, month and datetime pickers to the bottom of their input.
 * Mobile forms can opt into the viewport-aware placement above.
 */
export const configureElementPlusDatePicker = () => {
  if (!hasDatePickerProps(ElDatePicker)) return
  const props = ElDatePicker.props

  if (props.placement) {
    props.placement.default = 'bottom-start'
  }

  if (props.fallbackPlacements) {
    props.fallbackPlacements.default = ['bottom-start']
  }
}
