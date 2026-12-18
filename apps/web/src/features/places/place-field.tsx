import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
    Button,
    Chip,
    EmptyState,
    Form,
    Spinner,
    ToggleButton,
    ToggleButtonGroup,
} from '@heroui/react'
import { List, Map as MapIcon, MapPin, MapPinned, Search } from 'lucide-react'
import type { PlaceClient } from '@fan/client'
import type { Coordinates, Place } from '@fan/contracts'
import { distanceMeters, formatDistance, getErrorText } from '@fan/core'
import { usePlacePicker } from '@fan/hooks'
import { ErrorToast, ModalBody, ModalFooter, ModalSheet, TextField } from '../../ui'
import { CityPicker } from './city-picker'
import { PlaceMap } from './place-map'
import styles from './place-field.module.css'

export function browserPosition(signal: AbortSignal) {
    return new Promise<Coordinates>((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error('Location unavailable'))
        // Browser permission prompts can outlast the Geolocation API's own timeout.
        const timer = setTimeout(() => reject(new Error('Location timeout')), 7000)
        const stop = () => clearTimeout(timer)
        signal.addEventListener(
            'abort',
            () => {
                stop()
                reject(signal.reason)
            },
            { once: true },
        )
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
                stop()
                resolve({ longitude: coords.longitude, latitude: coords.latitude })
            },
            (error) => {
                stop()
                reject(error)
            },
            { enableHighAccuracy: true, maximumAge: 60000, timeout: 6000 },
        )
    })
}

function scrollItemIntoContainer(container: HTMLElement | null, item: HTMLElement | null) {
    if (!container || !item) return
    const top = item.offsetTop
    const bottom = top + item.offsetHeight
    if (top < container.scrollTop) {
        container.scrollTop = Math.max(0, top - 4)
    } else if (bottom > container.scrollTop + container.clientHeight) {
        container.scrollTop = bottom - container.clientHeight + 4
    }
}

export interface PlaceFieldProps {
    compact?: boolean
    children?: ReactNode
    api: PlaceClient
    label: string
    value?: Place
    onChange: (place?: Place) => void
}

export function PlaceField({ api, label, value, onChange, compact, children }: PlaceFieldProps) {
    const resultId = useId()
    const resultsRef = useRef<HTMLDivElement>(null)
    const [mobileView, setMobileView] = useState<'list' | 'map'>('list')
    const locate = useCallback(
        async (signal: AbortSignal) => {
            const point = await browserPosition(signal)
            signal.throwIfAborted()
            return api.convertGps(point)
        },
        [api],
    )
    const {
        open,
        location,
        city,
        detectedCity,
        cityCenter,
        chooseCity,
        scope,
        setMapCenter,
        noRegion,
        keyword,
        index,
        setIndex,
        places,
        selected,
        status,
        error,
        openPicker,
        closePicker,
        updateKeyword,
        submitSearch,
        pickPoint,
        searchNearby,
    } = usePlacePicker(api, value, locate)

    useEffect(() => {
        if (mobileView !== 'list' || !places.length) return
        scrollItemIntoContainer(resultsRef.current, document.getElementById(resultId + index))
    }, [mobileView, index, places.length, resultId])

    const handleOpenPicker = () => {
        setMobileView('list')
        openPicker()
    }

    const areaLabel = keyword.trim() ? '搜索此区域' : ''
    const searchLabel = {
        city:
            city === undefined
                ? '正在定位城市…'
                : city
                  ? city.name
                  : noRegion
                    ? '请选择城市'
                    : areaLabel,
        area: areaLabel,
        point: '地图选点及周边地点',
    }[scope]

    const mapNotice =
        status === 'loading'
            ? '搜索中…'
            : status === 'empty'
              ? '找不到相关地点'
              : status === 'error'
                ? null
                : !places.length && !noRegion
                  ? '轻点地图可直接选点'
                  : null

    return (
        <div className={compact ? styles.travelPair : styles.pair}>
            {status === 'error' && <ErrorToast message={getErrorText(error)} />}
            <TextField
                label={label}
                maxLength={160}
                placeholder={compact ? label : '输入地点名称'}
                value={value?.placeName ?? ''}
                onChange={(placeName) => onChange(placeName ? { placeName } : undefined)}
            />
            <Button
                type="button"
                variant={compact ? 'ghost' : 'secondary'}
                isIconOnly={compact}
                aria-label={compact ? label + '地图选点' : undefined}

                className={styles.mapTrigger}
                onPress={handleOpenPicker}
            >
                {compact ? (
                    <MapPinned size={19} />
                ) : (
                    <>
                        <MapPin size={16} />
                        <span>地图选点</span>
                    </>
                )}
            </Button>
            {children}

            {open && noRegion && <ErrorToast message="无法定位，请选择城市" />}
            <ModalSheet title="地图选点" open={open} size="xl" onClose={closePicker}>
                <ModalBody>
                    <Form
                        className={styles.modalForm}
                        onSubmit={(event) => {
                            event.preventDefault()
                            event.stopPropagation()
                            if (keyword.trim() && !noRegion) setMobileView('list')
                            submitSearch()
                        }}
                    >
                        <div className={styles.pair}>
                            <TextField
                                className={styles.searchField}
                                label="搜索地点"
                                enterKeyHint="search"
                                placeholder="输入城市、商圈或店名"
                                maxLength={80}
                                value={keyword}
                                onChange={updateKeyword}
                            />
                            <Button
                                type="submit"
                                className={styles.searchBtn}
                                isDisabled={noRegion || !keyword.trim() || status === 'loading'}
                            >
                                <Search size={16} />
                                搜索
                            </Button>
                        </div>

                        <div className={styles.scope}>
                            <span role="status">{searchLabel}</span>
                            <CityPicker
                                api={api}
                                current={city ?? undefined}
                                detected={detectedCity ?? undefined}
                                onSelect={chooseCity}
                            />
                        </div>

                        <ToggleButtonGroup
                            className={styles.modeSwitch}
                            fullWidth
                            isDetached
                            selectionMode="single"
                            disallowEmptySelection
                            aria-label="视图切换"
                            selectedKeys={[mobileView]}
                            onSelectionChange={(keys) => {
                                if (keys.has('list')) setMobileView('list')
                                else if (keys.has('map')) setMobileView('map')
                            }}
                        >
                            <ToggleButton variant="ghost" className={styles.modeOption} id="list">
                                <List size={15} />
                                <span>列表</span>
                                {places.length > 0 && (
                                    <Chip size="sm" className={styles.modeCount}>
                                        {places.length}
                                    </Chip>
                                )}
                            </ToggleButton>
                            <ToggleButton variant="ghost" className={styles.modeOption} id="map">
                                <MapIcon size={15} />
                                <span>地图</span>
                            </ToggleButton>
                        </ToggleButtonGroup>

                        <div className={styles.browse} data-mobile-view={mobileView}>
                            <div className={styles.mapPane}>
                                <PlaceMap
                                    cityCenter={cityCenter}
                                    location={location ?? undefined}
                                    onCenterChange={setMapCenter}
                                    onPick={pickPoint}
                                    onNearby={searchNearby}
                                    api={api}
                                    places={places}
                                    selectedIndex={index}
                                    enabled={open}
                                    onSelect={setIndex}
                                />
                                {mapNotice && (
                                    <p
                                        className={styles.mapNotice}
                                        role={status === 'idle' ? undefined : 'status'}
                                    >
                                        {mapNotice}
                                    </p>
                                )}
                            </div>

                            <div className={styles.listPane}>
                                {!places.length && (
                                    <EmptyState className={styles.status} role="status">
                                        {status === 'loading' && <Spinner aria-label="搜索中" />}
                                        {status === 'empty' && <p>找不到相关地点</p>}

                                        {status === 'idle' && !selected && !noRegion && (
                                            <>
                                                <MapPin size={24} />
                                                <p>搜索后，在地图或列表中选择</p>
                                                <Button
                                                    variant="ghost"
                                                    type="button"
                                                    className={styles.openMapBtn}
                                                    onPress={() => setMobileView('map')}
                                                >
                                                    <MapIcon size={15} />
                                                    在地图上直接选点
                                                </Button>
                                            </>
                                        )}
                                    </EmptyState>
                                )}
                                {places.length > 0 && (
                                    <div ref={resultsRef} className={styles.results}>
                                        {places.map((place, placeIndex) => (
                                            <ToggleButton
                                                variant="ghost"
                                                id={resultId + placeIndex}
                                                className={styles.result}
                                                key={placeIndex}
                                                isSelected={index === placeIndex}
                                                onPress={() => setIndex(placeIndex)}
                                            >
                                                <span className={styles.resultHeading}>
                                                    <span className={styles.resultTitle}>
                                                        <span className={styles.number}>
                                                            {placeIndex + 1}
                                                        </span>
                                                        {place.placeName}
                                                    </span>
                                                    {location && place.coordinates && (
                                                        <span
                                                            className={styles.distance}
                                                            title="距我的直线距离"
                                                        >
                                                            {formatDistance(
                                                                distanceMeters(
                                                                    location,
                                                                    place.coordinates,
                                                                ),
                                                            )}
                                                        </span>
                                                    )}
                                                </span>
                                                {place.address && (
                                                    <span className={styles.resultAddress}>
                                                        {place.address}
                                                    </span>
                                                )}
                                            </ToggleButton>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </Form>
                </ModalBody>
                <ModalFooter>
                    <div className={styles.footer}>
                        <div className={styles.selection} aria-live="polite">
                            <MapPin size={17} />
                            <div className={styles.selectionText}>
                                <span className={styles.selectionName}>
                                    {selected?.placeName ?? '尚未选择地点'}
                                </span>
                                {selected?.address && (
                                    <span className={styles.selectionAddress}>
                                        {selected.address}
                                    </span>
                                )}
                            </div>
                        </div>
                        <Button
                            type="button"
                            className={styles.confirmBtn}
                            isDisabled={!selected}
                            onPress={() => {
                                if (selected) {
                                    onChange(selected)
                                    closePicker()
                                }
                            }}
                        >
                            确认选点
                        </Button>
                    </div>
                </ModalFooter>
            </ModalSheet>
        </div>
    )
}
