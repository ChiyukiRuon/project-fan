import type { Place } from '@fan/contracts'

// AMap POI snapshot (GCJ-02). Seeding never requires a map key or a live request.
function poi(
    id: string,
    placeName: string,
    address: string,
    longitude: number,
    latitude: number,
): Place {
    return {
        placeName,
        address,
        reference: { provider: 'amap', id },
        coordinates: { longitude, latitude },
    }
}

export const hangzhou = {
    louwailou: poi(
        'B023B09325',
        '楼外楼(杭州西湖风景名胜区店)',
        '西湖街道孤山路30号(近平湖秋月)',
        120.140723,
        30.250209,
    ),
    zhiweiguan: poi(
        'B0FFH154X7',
        '知味观(湖滨总店)',
        '仁和路83-1号(龙翔桥地铁站C口步行210米)',
        120.163591,
        30.252629,
    ),
    xinbailu: poi(
        'B0FFF660T6',
        '新白鹿餐厅(西湖银泰店)',
        '延安路98号西湖银泰百货L2',
        120.165828,
        30.243053,
    ),
    grandma: poi(
        'B0FFILGZJR',
        '外婆家(湖滨店)',
        '平海路245号湖滨in77B区2楼(近音乐喷泉)',
        120.16363,
        30.254309,
    ),
    kuiyuanguan: poi('B023B08YIW', '奎元馆(解放路店)', '解放路154号', 120.170208, 30.250933),
    greenTea: poi(
        'B023B0BCMW',
        '绿茶餐厅(龙井路店)',
        '龙井路83号(浙江宾馆后门斜对面)',
        120.123486,
        30.232349,
    ),
    longxiangqiao: poi('BX10023398', '龙翔桥地铁站C口', '1号线', 120.163816, 30.254153),
}
