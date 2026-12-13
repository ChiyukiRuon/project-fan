import { Button, Calendar, DateField, DatePicker, Label, TimeField } from '@heroui/react'
import { parseDateTime, type CalendarDateTime } from '@internationalized/date'
import { ErrorBanner } from '../../../ui'

export interface ScheduleTimeInputProps {
    label: string
    value: string
    onChange: (value: string) => void
    required?: boolean
    max?: string
}

export function ScheduleTimeInput({
    label,
    value,
    onChange,
    required,
    max,
}: ScheduleTimeInputProps) {
    const invalidOrder = Boolean(max && value > max)
    return (
        <DatePicker<CalendarDateTime>
            value={value ? parseDateTime(value) : null}
            onChange={(date) => onChange(date ? date.toString().slice(0, 16) : '')}
            granularity="minute"
            hourCycle={24}
            shouldForceLeadingZeros
            shouldCloseOnSelect={false}
            isRequired={required}
            maxValue={max ? parseDateTime(max) : undefined}
            isInvalid={invalidOrder}
        >
            {({ state }) => (
                <>
                    <Label>{label}</Label>
                    <DateField.Group fullWidth>
                        <DateField.Input>
                            {(segment) => <DateField.Segment segment={segment} />}
                        </DateField.Input>
                        <DateField.Suffix>
                            <DatePicker.Trigger>
                                <DatePicker.TriggerIndicator />
                            </DatePicker.Trigger>
                        </DateField.Suffix>
                    </DateField.Group>
                    {invalidOrder && <ErrorBanner message="集合时间不能晚于用餐时间" />}
                    <DatePicker.Popover className="flex flex-col gap-3">
                        <Calendar aria-label={label}>
                            <Calendar.Header>
                                <Calendar.YearPickerTrigger>
                                    <Calendar.YearPickerTriggerHeading />
                                    <Calendar.YearPickerTriggerIndicator />
                                </Calendar.YearPickerTrigger>
                                <Calendar.NavButton slot="previous" />
                                <Calendar.NavButton slot="next" />
                            </Calendar.Header>
                            <Calendar.Grid>
                                <Calendar.GridHeader>
                                    {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                                </Calendar.GridHeader>
                                <Calendar.GridBody>
                                    {(date) => <Calendar.Cell date={date} />}
                                </Calendar.GridBody>
                            </Calendar.Grid>
                            <Calendar.YearPickerGrid>
                                <Calendar.YearPickerGridBody>
                                    {({ year }) => <Calendar.YearPickerCell year={year} />}
                                </Calendar.YearPickerGridBody>
                            </Calendar.YearPickerGrid>
                        </Calendar>
                        <div className="flex items-center gap-2">
                            <TimeField
                                aria-label={label}
                                granularity="minute"
                                hourCycle={24}
                                shouldForceLeadingZeros
                                value={state.timeValue}
                                onChange={(time) => {
                                    if (time) state.setTimeValue(time)
                                }}
                            >
                                <TimeField.Group variant="secondary">
                                    <TimeField.Input>
                                        {(segment) => <TimeField.Segment segment={segment} />}
                                    </TimeField.Input>
                                </TimeField.Group>
                            </TimeField>
                            <div className="ml-auto flex gap-1">
                                {!required && (
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onPress={() => {
                                            state.setValue(null)
                                            state.close()
                                        }}
                                    >
                                        清空
                                    </Button>
                                )}
                                <Button size="sm" onPress={() => state.close()}>
                                    完成
                                </Button>
                            </div>
                        </div>
                    </DatePicker.Popover>
                </>
            )}
        </DatePicker>
    )
}
