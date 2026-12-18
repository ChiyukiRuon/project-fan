import { Button, EmptyState, Spinner, ToggleButton } from '@heroui/react'
import { useState } from 'react'
import { Check, ChevronDown, LocateFixed } from 'lucide-react'
import type { PlaceClient } from '@fan/client'
import type { CityOption, SearchCity } from '@fan/contracts'
import { ErrorToast, ModalBody, ModalSheet, TextField, useDelayedFlag } from '../../ui'
import styles from './city-picker.module.css'

interface CityPickerProps {
    api: Pick<PlaceClient, 'cities'>
    current?: SearchCity
    detected?: SearchCity
    onSelect: (city: CityOption | null) => void
}

function sameCity(a: SearchCity | undefined, b: SearchCity) {
    return a?.region === b.region || a?.region === b.name || a?.name === b.region
}

export function CityPicker({ api, current, detected, onSelect }: CityPickerProps) {
    const [open, setOpen] = useState(false)
    const [cities, setCities] = useState<CityOption[]>()
    const [query, setQuery] = useState('')
    const [loading, setLoading] = useState(false)
    const waiting = useDelayedFlag(loading)
    const [failed, setFailed] = useState(false)
    const keyword = query.trim()
    const matches = cities?.filter(
        (city) =>
            !sameCity(detected, city) &&
            (city.name.includes(keyword) || city.province.includes(keyword)),
    )
    const matchesDetected = detected?.name.includes(keyword)

    async function load() {
        if (loading || cities) return
        setLoading(true)
        setFailed(false)
        try {
            setCities(await api.cities())
        } catch {
            setFailed(true)
        } finally {
            setLoading(false)
        }
    }

    function choose(city: CityOption | null) {
        onSelect(city)
        setOpen(false)
    }

    return (
        <>
            <Button
                variant="ghost"
                type="button"
                className={styles.trigger}
                onPress={() => {
                    setOpen(true)
                    setQuery('')
                    void load()
                }}
            >
                {current ? '切换城市' : '选择城市'}
                <ChevronDown size={15} />
            </Button>
            <ModalSheet open={open} title="选择城市" onClose={() => setOpen(false)}>
                <ModalBody>
                    <TextField
                        label="城市或省份"
                        placeholder="输入城市或省份名称"
                        value={query}
                        onChange={setQuery}
                        onKeyDown={(event) => {
                            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                            event.preventDefault()
                            if (matchesDetected && !matches?.length) choose(null)
                            else if (!matchesDetected && matches?.length === 1) choose(matches[0]!)
                        }}
                    />
                    <div className={styles.list} key={query}>
                        {detected && (
                            <ToggleButton
                                variant="ghost"
                                className={styles.detected}
                                isSelected={sameCity(current, detected)}
                                onPress={() => choose(null)}
                            >
                                <LocateFixed size={16} />
                                {detected.name}
                                <span>当前定位</span>
                                {sameCity(current, detected) && <Check size={16} />}
                            </ToggleButton>
                        )}
                        {waiting && <Spinner aria-label="正在加载城市" />}
                        {failed && <ErrorToast message="获取城市失败，请重试" />}
                        {failed && (
                            <Button variant="ghost" type="button" onPress={load}>
                                重新加载城市
                            </Button>
                        )}
                        {!matchesDetected && matches?.length === 0 && (
                            <EmptyState role="status">未找到相关城市</EmptyState>
                        )}
                        {matches?.map((city) => (
                            <ToggleButton
                                variant="ghost"
                                key={city.region}
                                isSelected={sameCity(current, city)}
                                onPress={() => choose(city)}
                            >
                                {city.name}
                                {city.name !== city.province && <span>{city.province}</span>}
                                {sameCity(current, city) && <Check size={16} />}
                            </ToggleButton>
                        ))}
                    </div>
                </ModalBody>
            </ModalSheet>
        </>
    )
}
