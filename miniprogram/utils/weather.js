const storage = require('../services/storage');
const { formatDate, formatTime } = require('./date');

const CITY_STORE_KEY = 'mm_weather_city_v1';
const CITY_MANUAL_FLAG_KEY = 'mm_weather_city_manual_v1';
const GEO_LOC_KEY = 'mm_weather_geo_v1';
const CACHE_STORE_KEY = 'mm_weather_cache_v1';
const MANUAL_STORE_KEY = 'mm_weather_manual_v1';
const CACHE_TTL_MS = 30 * 60 * 1000;
const GEO_TTL_MS = 6 * 60 * 60 * 1000;

const CITIES = [
  { name: '北京', lat: 39.9042, lon: 116.4074 },
  { name: '上海', lat: 31.2304, lon: 121.4737 },
  { name: '广州', lat: 23.1291, lon: 113.2644 },
  { name: '深圳', lat: 22.5431, lon: 114.0579 },
  { name: '杭州', lat: 30.2741, lon: 120.1551 },
  { name: '南京', lat: 32.0603, lon: 118.7969 },
  { name: '成都', lat: 30.5728, lon: 104.0668 },
  { name: '重庆', lat: 29.563, lon: 106.5516 },
  { name: '武汉', lat: 30.5928, lon: 114.3055 },
  { name: '西安', lat: 34.3416, lon: 108.9398 },
  { name: '天津', lat: 39.0842, lon: 117.2009 },
  { name: '苏州', lat: 31.2989, lon: 120.5853 },
  { name: '郑州', lat: 34.7466, lon: 113.6253 },
  { name: '长沙', lat: 28.2282, lon: 112.9388 },
  { name: '青岛', lat: 36.0671, lon: 120.3826 },
  { name: '大连', lat: 38.914, lon: 121.6147 },
  { name: '沈阳', lat: 41.8057, lon: 123.4315 },
  { name: '哈尔滨', lat: 45.8038, lon: 126.535 },
  { name: '济南', lat: 36.6512, lon: 117.1201 },
  { name: '福州', lat: 26.0745, lon: 119.2965 },
  { name: '厦门', lat: 24.4798, lon: 118.0894 },
  { name: '合肥', lat: 31.8206, lon: 117.2272 },
  { name: '昆明', lat: 24.8801, lon: 102.8329 },
  { name: '南宁', lat: 22.817, lon: 108.3665 },
  { name: '贵阳', lat: 26.647, lon: 106.6302 },
  { name: '太原', lat: 37.8706, lon: 112.5489 },
  { name: '石家庄', lat: 38.0428, lon: 114.5149 },
  { name: '长春', lat: 43.8171, lon: 125.3235 },
  { name: '南昌', lat: 28.682, lon: 115.8579 },
  { name: '海口', lat: 20.044, lon: 110.1999 },
  { name: '兰州', lat: 36.0611, lon: 103.8343 },
  { name: '乌鲁木齐', lat: 43.8256, lon: 87.6168 },
  { name: '宁波', lat: 29.8683, lon: 121.544 },
  { name: '无锡', lat: 31.4912, lon: 120.3119 },
  { name: '东莞', lat: 23.0207, lon: 113.7518 },
  { name: '佛山', lat: 23.0215, lon: 113.1214 }
];

const CITY_NAMES = CITIES.map((c) => c.name);
const WEATHER_CONDITIONS = ['☀️ 晴天', '⛅ 多云', '☁️ 阴天', '🌧️ 小雨', '💨 大风', '❄️ 下雪'];

function findCity(name) {
  return CITIES.find((c) => c.name === name) || CITIES[1]; // 默认上海
}

function getStore(key) {
  if (typeof wx !== 'undefined' && wx.getStorageSync) {
    try {
      return wx.getStorageSync(key);
    } catch (e) {
      return null;
    }
  }
  return null;
}

function setStore(key, val) {
  if (typeof wx !== 'undefined' && wx.setStorageSync) {
    try {
      wx.setStorageSync(key, val);
    } catch (e) {}
  }
}

function removeStore(key) {
  if (typeof wx !== 'undefined' && wx.removeStorageSync) {
    try {
      wx.removeStorageSync(key);
    } catch (e) {}
  }
}

function getSelectedCityName() {
  const saved = getStore(CITY_STORE_KEY);
  return saved && CITY_NAMES.includes(saved) ? saved : '上海';
}

function saveSelectedCityName(name, isManualPick) {
  if (CITY_NAMES.includes(name)) {
    setStore(CITY_STORE_KEY, name);
    if (isManualPick) {
      setStore(CITY_MANUAL_FLAG_KEY, true);
      removeStore(GEO_LOC_KEY);
    }
  }
}

function findNearestCity(lat, lon) {
  let best = CITIES[1];
  let bestDist = Infinity;
  CITIES.forEach((c) => {
    const dLat = c.lat - lat;
    const dLon = (c.lon - lon) * Math.cos((lat * Math.PI) / 180);
    const dist = dLat * dLat + dLon * dLon;
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  });
  return { city: best, approxKm: Math.round(Math.sqrt(bestDist) * 111) };
}

function getSavedGeoLocation() {
  const geo = getStore(GEO_LOC_KEY);
  if (geo && Number.isFinite(Number(geo.lat)) && Number.isFinite(Number(geo.lon))) {
    return geo;
  }
  return null;
}

function requestWxLocation() {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.getLocation !== 'function') {
      return reject(new Error('当前环境不支持定位'));
    }
    wx.getLocation({
      type: 'wgs84',
      success: (res) => {
        if (res && Number.isFinite(Number(res.latitude)) && Number.isFinite(Number(res.longitude))) {
          resolve({ lat: Number(res.latitude), lon: Number(res.longitude) });
        } else {
          reject(new Error('未获取到有效经纬度'));
        }
      },
      fail: (err) => reject(err)
    });
  });
}

async function resolveTargetLocation(options) {
  const opts = options || {};
  const now = Date.now();
  const manualPinned = Boolean(getStore(CITY_MANUAL_FLAG_KEY));
  const savedGeo = getSavedGeoLocation();

  if (opts.forceLocation || (!manualPinned && (!savedGeo || now - (savedGeo.savedAt || 0) > GEO_TTL_MS))) {
    try {
      const pos = await requestWxLocation();
      const nearest = findNearestCity(pos.lat, pos.lon);
      const displayName = nearest.approxKm <= 60 ? nearest.city.name : `${nearest.city.name}周边`;
      const geoObj = {
        name: displayName,
        nearestCity: nearest.city.name,
        lat: pos.lat,
        lon: pos.lon,
        savedAt: now,
        autoLocated: true
      };
      setStore(GEO_LOC_KEY, geoObj);
      setStore(CITY_STORE_KEY, nearest.city.name);
      removeStore(CITY_MANUAL_FLAG_KEY);
      return geoObj;
    } catch (e) {
      if (opts.forceLocation) {
        throw e;
      }
    }
  }

  if (!manualPinned && savedGeo) {
    return savedGeo;
  }

  const city = findCity(opts.cityName || getSelectedCityName());
  return { name: city.name, nearestCity: city.name, lat: city.lat, lon: city.lon, autoLocated: false };
}

function describeWeatherCode(code) {
  const n = Number(code);
  if (n === 0) return { label: '晴天', icon: '☀️', condition: 'sunny' };
  if (n === 1 || n === 2) return { label: '多云', icon: '⛅', condition: 'cloudy' };
  if (n === 3 || n === 45 || n === 48) return { label: '阴天', icon: '☁️', condition: 'overcast' };
  if ((n >= 51 && n <= 67) || (n >= 80 && n <= 82) || (n >= 95 && n <= 99)) {
    return { label: '小雨', icon: '🌧️', condition: 'rain' };
  }
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) {
    return { label: '下雪', icon: '❄️', condition: 'snow' };
  }
  return { label: '多云', icon: '⛅', condition: 'cloudy' };
}

function parseManualCondition(label) {
  const txt = String(label || '☀️ 晴天');
  if (txt.includes('雨')) return { label: '小雨', icon: '🌧️', condition: 'rain' };
  if (txt.includes('雪')) return { label: '下雪', icon: '❄️', condition: 'snow' };
  if (txt.includes('风')) return { label: '大风', icon: '💨', condition: 'wind' };
  if (txt.includes('阴')) return { label: '阴天', icon: '☁️', condition: 'overcast' };
  if (txt.includes('多云')) return { label: '多云', icon: '⛅', condition: 'cloudy' };
  return { label: '晴天', icon: '☀️', condition: 'sunny' };
}

function getManualWeatherForToday(cityName, nowTs) {
  const ts = nowTs || Date.now();
  const today = formatDate(ts);
  const saved = getStore(MANUAL_STORE_KEY);
  if (!saved || saved.date !== today) return null;
  if (cityName && saved.city && saved.city !== cityName) return null;
  return saved;
}

function saveManualWeatherForToday(cityName, input, nowTs) {
  const ts = nowTs || Date.now();
  const today = formatDate(ts);
  const city = findCity(cityName || getSelectedCityName());
  const minRaw = Number(input.minTemp);
  const maxRaw = Number(input.maxTemp);
  const curRaw = Number(input.currentTemp);
  const validMin = Number.isFinite(minRaw) ? Math.round(minRaw) : 12;
  const validMax = Number.isFinite(maxRaw) ? Math.round(maxRaw) : validMin + 6;
  const minTemp = Math.min(validMin, validMax);
  const maxTemp = Math.max(validMin, validMax);
  const currentTemp = Number.isFinite(curRaw)
    ? Math.round(curRaw)
    : Math.round((minTemp + maxTemp) / 2);
  const desc = parseManualCondition(input.conditionLabel);

  const weather = {
    city: city.name,
    date: today,
    currentTemp,
    apparentTemp: desc.condition === 'wind' ? currentTemp - 2 : currentTemp,
    minTemp,
    maxTemp,
    humidity: desc.condition === 'rain' ? 80 : 55,
    windSpeed: desc.condition === 'wind' ? 24 : 10,
    precipProb: desc.condition === 'rain' ? 75 : 10,
    weatherLabel: desc.label,
    weatherIcon: desc.icon,
    condition: desc.condition,
    conditionLabel: input.conditionLabel || `${desc.icon} ${desc.label}`,
    source: 'manual',
    sourceText: '手动校准天气',
    updatedAtText: formatTime(ts)
  };
  setStore(MANUAL_STORE_KEY, weather);
  return weather;
}

function clearManualWeatherForToday() {
  removeStore(MANUAL_STORE_KEY);
}

function buildFallbackWeather(cityObj, nowTs) {
  const ts = nowTs || Date.now();
  const city = typeof cityObj === 'string' ? findCity(cityObj) : cityObj || findCity('上海');
  const month = new Date(ts).getMonth() + 1;
  const annualMean = 24 - Math.max(0, city.lat - 20) * 0.68;
  const amp = 6 + Math.max(0, city.lat - 20) * 0.42;
  const seasonal = -Math.cos(((month - 1) / 12) * 2 * Math.PI);
  const avgTemp = Math.round(annualMean + amp * seasonal);
  const minTemp = avgTemp - 4;
  const maxTemp = avgTemp + 4;
  const currentTemp = avgTemp + 1;

  return {
    city: city.name,
    date: formatDate(ts),
    currentTemp,
    apparentTemp: currentTemp,
    minTemp,
    maxTemp,
    humidity: 55,
    windSpeed: 10,
    precipProb: 15,
    weatherLabel: '参考气候',
    weatherIcon: '⛅',
    condition: 'cloudy',
    source: 'fallback',
    sourceText: '参考气候（可点刷新或手动调温）',
    updatedAtText: formatTime(ts)
  };
}

function parseOpenMeteoResponse(raw, cityObj, nowTs) {
  const ts = nowTs || Date.now();
  const city = typeof cityObj === 'string' ? findCity(cityObj) : cityObj || findCity('上海');
  const c = (raw && raw.current) || {};
  const d = (raw && raw.daily) || {};
  const code =
    c.weather_code != null
      ? Number(c.weather_code)
      : Array.isArray(d.weather_code)
        ? Number(d.weather_code[0])
        : 1;
  const desc = describeWeatherCode(code);

  const curNum = Number(c.temperature_2m);
  const currentTemp = Number.isFinite(curNum) ? Math.round(curNum) : 20;
  const appNum = Number(c.apparent_temperature);
  const apparentTemp = Number.isFinite(appNum) ? Math.round(appNum) : currentTemp;

  const minRaw = Array.isArray(d.temperature_2m_min) ? Number(d.temperature_2m_min[0]) : currentTemp - 4;
  const maxRaw = Array.isArray(d.temperature_2m_max) ? Number(d.temperature_2m_max[0]) : currentTemp + 4;
  const minTemp = Number.isFinite(minRaw) ? Math.round(minRaw) : currentTemp - 4;
  const maxTemp = Number.isFinite(maxRaw) ? Math.round(maxRaw) : currentTemp + 4;

  const humRaw = Number(c.relative_humidity_2m);
  const humidity = Number.isFinite(humRaw) ? Math.round(humRaw) : 55;
  const windRaw = Number(
    c.wind_speed_10m != null
      ? c.wind_speed_10m
      : Array.isArray(d.wind_speed_10m_max)
        ? d.wind_speed_10m_max[0]
        : 8
  );
  const windSpeed = Number.isFinite(windRaw) ? Math.round(windRaw) : 8;
  const probRaw = Array.isArray(d.precipitation_probability_max)
    ? Number(d.precipitation_probability_max[0])
    : 10;
  const precipProb = Number.isFinite(probRaw) ? Math.round(probRaw) : 10;

  return {
    city: city.name,
    date: formatDate(ts),
    currentTemp,
    apparentTemp,
    minTemp: Math.min(minTemp, maxTemp),
    maxTemp: Math.max(minTemp, maxTemp),
    humidity,
    windSpeed,
    precipProb,
    weatherLabel: desc.label,
    weatherIcon: desc.icon,
    condition: desc.condition,
    source: 'live',
    sourceText: '实时天气 · Open-Meteo',
    updatedAtText: formatTime(ts)
  };
}

function requestOpenMeteoViaWx(city) {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.request !== 'function') {
      return reject(new Error('wx.request unavailable'));
    }
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max' +
      '&timezone=Asia%2FShanghai&forecast_days=1';
    wx.request({
      url,
      method: 'GET',
      timeout: 6000,
      success: (res) => {
        if (res && res.statusCode === 200 && res.data && res.data.current) {
          resolve(res.data);
        } else {
          reject(new Error('天气接口返回异常'));
        }
      },
      fail: (err) => reject(err)
    });
  });
}

async function fetchTodayWeather(cityName, options) {
  const opts = options || {};
  const now = Date.now();
  const today = formatDate(now);
  const loc = await resolveTargetLocation({
    cityName,
    forceLocation: Boolean(opts.forceLocation)
  });

  const cached = getStore(CACHE_STORE_KEY);
  if (!opts.forceRefresh && !opts.forceLocation) {
    const manual = getManualWeatherForToday(loc.name, now) || getManualWeatherForToday(loc.nearestCity, now);
    if (manual) return manual;

    if (
      cached &&
      cached.city === loc.name &&
      cached.date === today &&
      cached.savedAt &&
      now - cached.savedAt <= CACHE_TTL_MS &&
      cached.weather
    ) {
      return cached.weather;
    }
  } else if (opts.clearManual || opts.forceLocation) {
    clearManualWeatherForToday();
  } else {
    const manual = getManualWeatherForToday(loc.name, now) || getManualWeatherForToday(loc.nearestCity, now);
    if (manual) return manual;
  }

  try {
    let raw = null;
    if (storage.isCloudMode()) {
      const res = await wx.cloud.callFunction({
        name: 'familyApi',
        data: { action: 'getWeather', lat: loc.lat, lon: loc.lon }
      });
      if (res && res.result && res.result.ok && res.result.data) {
        raw = res.result.data;
      }
    }
    if (!raw) {
      raw = await requestOpenMeteoViaWx(loc);
    }
    const weather = parseOpenMeteoResponse(raw, loc, now);
    weather.autoLocated = Boolean(loc.autoLocated);
    setStore(CACHE_STORE_KEY, {
      city: loc.name,
      date: today,
      savedAt: now,
      weather
    });
    return weather;
  } catch (err) {
    // 瞬时请求超时时，优先保留 12 小时内同城真实天气缓存，避免被公式气候覆盖
    if (
      cached &&
      cached.weather &&
      (cached.city === loc.name || cached.city === loc.nearestCity) &&
      cached.savedAt &&
      now - cached.savedAt <= 12 * 3600000
    ) {
      return {
        ...cached.weather,
        source: 'stale_cache',
        sourceText: `缓存天气（${cached.weather.updatedAtText || '稍早前'}，刷新失败）`,
        refreshFailed: true
      };
    }
    const fb = buildFallbackWeather(loc, now);
    fb.refreshFailed = true;
    return fb;
  }
}

module.exports = {
  CITIES,
  CITY_NAMES,
  WEATHER_CONDITIONS,
  findCity,
  findNearestCity,
  getSelectedCityName,
  saveSelectedCityName,
  describeWeatherCode,
  getManualWeatherForToday,
  saveManualWeatherForToday,
  clearManualWeatherForToday,
  buildFallbackWeather,
  parseOpenMeteoResponse,
  fetchTodayWeather
};
