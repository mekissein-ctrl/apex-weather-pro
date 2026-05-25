const apiKey = '177afeb48a173e0fd2fd82b0ed10c763';  // <--- PASTE YOUR KEY HERE
let currentUnit = localStorage.getItem('apexWeatherUnit') || 'metric';
let favorites = JSON.parse(localStorage.getItem('apexWeatherFavs')) || ['London', 'Tokyo', 'New York'];
let chartInstance = null;
let mapInstance = null;
let mapMarker = null;
let precipitationLayer = null; 

// 1. Initialize Progressive Web App (Service Worker)
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.log("PWA Registration Failed:", err));
}

const elements = {
    searchBtn: document.getElementById('searchBtn'),
    locationBtn: document.getElementById('locationBtn'),
    favoriteBtn: document.getElementById('favoriteBtn'),
    voiceBtn: document.getElementById('voiceBtn'),
    cityInput: document.getElementById('cityInput'),
    unitCheckbox: document.getElementById('unitCheckbox'),
    cityName: document.getElementById('cityName'),
    currentDate: document.getElementById('currentDate'),
    temperature: document.getElementById('temperature'),
    description: document.getElementById('description'),
    weatherIcon: document.getElementById('weatherIcon'),
    highTemp: document.getElementById('highTemp'),
    lowTemp: document.getElementById('lowTemp'),
    humidityVal: document.getElementById('humidityVal'),
    windVal: document.getElementById('windVal'),
    sunriseVal: document.getElementById('sunriseVal'),
    sunsetVal: document.getElementById('sunsetVal'),
    visibilityVal: document.getElementById('visibilityVal'),
    forecastTrack: document.getElementById('forecastContainer'),
    bgVideo: document.getElementById('bgVideo'),
    savedCities: document.getElementById('savedCitiesContainer'),
    weatherAlert: document.getElementById('weatherAlert'),
    alertMessage: document.getElementById('alertMessage'),
    aqiVal: document.getElementById('aqiVal'),
    aqiDesc: document.getElementById('aqiDesc'),
    aqiCard: document.getElementById('aqiCard'),
    uvVal: document.getElementById('uvVal'),
    uvDesc: document.getElementById('uvDesc'),
    moonVal: document.getElementById('moonVal'),
    stargazeVal: document.getElementById('stargazeVal'),
    pollenVal: document.getElementById('pollenVal'),
    pollenDesc: document.getElementById('pollenDesc'),
    outfitBox: document.getElementById('outfitBox')
};

window.addEventListener('DOMContentLoaded', () => {
    elements.unitCheckbox.checked = (currentUnit === 'imperial');
    elements.currentDate.textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    renderFavoritesBar();
    const activeSessionCity = localStorage.getItem('apexWeatherCity') || 'London';
    triggerQuery(activeSessionCity);
    routeAmbientVideo("Clear"); 
});

elements.searchBtn.addEventListener('click', () => triggerQuery(elements.cityInput.value));
elements.cityInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') triggerQuery(elements.cityInput.value); });
elements.locationBtn.addEventListener('click', parseGPSLocation);
elements.favoriteBtn.addEventListener('click', toggleFavoriteState);
elements.unitCheckbox.addEventListener('change', toggleUnitSystem);
elements.voiceBtn.addEventListener('click', activateVoiceSearch);

// 2. Web Speech API (Voice Command)
function activateVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert("Voice search is not supported in this browser.");
        return;
    }
    const recognition = new SpeechRecognition();
    recognition.onstart = () => {
        elements.voiceBtn.classList.add('listening');
        elements.cityInput.placeholder = "Listening...";
    };
    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        elements.cityInput.value = transcript;
        triggerQuery(transcript);
    };
    recognition.onend = () => {
        elements.voiceBtn.classList.remove('listening');
        elements.cityInput.placeholder = "Search cities...";
    };
    recognition.start();
}

function toggleUnitSystem(e) {
    currentUnit = e.target.checked ? 'imperial' : 'metric';
    localStorage.setItem('apexWeatherUnit', currentUnit);
    const activeCity = elements.cityName.textContent;
    if(activeCity && activeCity !== "Location Error") triggerQuery(activeCity);
}

function triggerQuery(city) {
    if (!city.trim()) return;
    elements.cityName.textContent = "Loading...";
    executeNetworkRequests(`q=${encodeURIComponent(city)}`);
}

function parseGPSLocation() {
    if (navigator.geolocation) {
        elements.cityName.textContent = "Locating...";
        navigator.geolocation.getCurrentPosition(
            (pos) => executeNetworkRequests(`lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`),
            () => alert("GPS Access Blocked by Browser.")
        );
    }
}

async function executeNetworkRequests(queryString) {
    try {
        const weatherRes = await fetch(`https://api.openweathermap.org/data/2.5/weather?${queryString}&appid=${apiKey}&units=${currentUnit}`);
        if (!weatherRes.ok) throw new Error("Weather fetch failed");
        
        const currentData = await weatherRes.json();
        const lat = currentData.coord.lat;
        const lon = currentData.coord.lon;

        localStorage.setItem('apexWeatherCity', currentData.name);
        hydrateMainUI(currentData);
        routeAmbientVideo(currentData.weather[0].main);
        renderGeographicMap(lat, lon, currentData.name);
        
        // Calculate Moon Phase & Stargazing Locally (No API needed)
        processAstronomy(currentData.clouds.all);
        // Calculate Outfit Suggestion
        processOutfit(currentData.main.temp, currentData.weather[0].id, currentData.wind.speed);

        // Fetch OpenWeather Forecast
        try {
            const forecastRes = await fetch(`https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&appid=${apiKey}&units=${currentUnit}`);
            const forecastData = await forecastRes.json();
            hydrateForecastUI(forecastData);
            evaluateMeteorologicalHazards(currentData, forecastData);
        } catch (e) { console.warn("Forecast data failed to load."); }

        // Fetch OpenWeather AQI
        try {
            const airRes = await fetch(`https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${apiKey}`);
            const airData = await airRes.json();
            processAQI(airData.list[0].main.aqi);
        } catch (e) { console.warn("AQI data failed."); }

        // 3. Fetch Free Open-Meteo API for Pollen & UV Index
        try {
            const meteoRes = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=uv_index,grass_pollen,birch_pollen,ragweed_pollen`);
            const meteoData = await meteoRes.json();
            processMeteoData(meteoData.current);
        } catch (e) { 
            console.warn("Open-Meteo fetch failed."); 
            elements.uvVal.textContent = "--";
            elements.pollenVal.textContent = "--";
        }

    } catch (error) {
        elements.cityName.textContent = "Location Error";
        console.error("Critical Error:", error);
    }
}

// 4. Process UV and Pollen Data
function processMeteoData(current) {
    const uv = current.uv_index;
    elements.uvVal.textContent = uv.toFixed(1);
    if (uv <= 2) elements.uvDesc.textContent = "Low (No Protection Needed)";
    else if (uv <= 5) elements.uvDesc.textContent = "Moderate (Wear SPF)";
    else if (uv <= 7) elements.uvDesc.textContent = "High (Seek Shade)";
    else elements.uvDesc.textContent = "Extreme (Avoid Sun)";

    // Summing primary pollens to create a general index
    const totalPollen = (current.grass_pollen || 0) + (current.birch_pollen || 0) + (current.ragweed_pollen || 0);
    if (totalPollen < 5) {
        elements.pollenVal.textContent = "Low";
        elements.pollenDesc.textContent = "Clear breathing.";
    } else if (totalPollen < 50) {
        elements.pollenVal.textContent = "Moderate";
        elements.pollenDesc.textContent = "Allergy sufferers take note.";
    } else {
        elements.pollenVal.textContent = "High";
        elements.pollenDesc.textContent = "Antihistamines recommended.";
    }
}

// 5. Astronomical Math (Moon & Stargazing)
function processAstronomy(cloudCoverPct) {
    const date = new Date();
    // Synodic month calculation
    const synodic = 29.53058867;
    const baseDate = new Date("2000-01-06T18:14:00Z");
    let phase = ((date - baseDate) / 86400000) % synodic;
    if (phase < 0) phase += synodic;
    const fraction = phase / synodic;

    let phaseName = "";
    let phaseIcon = "";
    
    if (fraction <= 0.03 || fraction > 0.97) { phaseName = "New Moon"; phaseIcon = "🌑"; }
    else if (fraction <= 0.22) { phaseName = "Waxing Crescent"; phaseIcon = "🌒"; }
    else if (fraction <= 0.28) { phaseName = "First Quarter"; phaseIcon = "🌓"; }
    else if (fraction <= 0.47) { phaseName = "Waxing Gibbous"; phaseIcon = "🌔"; }
    else if (fraction <= 0.53) { phaseName = "Full Moon"; phaseIcon = "🌕"; }
    else if (fraction <= 0.72) { phaseName = "Waning Gibbous"; phaseIcon = "🌖"; }
    else if (fraction <= 0.78) { phaseName = "Last Quarter"; phaseIcon = "🌗"; }
    else { phaseName = "Waning Crescent"; phaseIcon = "🌘"; }

    elements.moonVal.textContent = `${phaseIcon} ${phaseName}`;

    if (cloudCoverPct < 20 && fraction < 0.25) elements.stargazeVal.textContent = "Excellent Stargazing";
    else if (cloudCoverPct > 60) elements.stargazeVal.textContent = "Cloudy (Poor Visibility)";
    else elements.stargazeVal.textContent = "Fair Visibility";
}

// 6. Dynamic Outfit Recommender
function processOutfit(temp, weatherId, wind) {
    let html = "";
    // Conversion check to normalize logic to Celsius
    let tempC = currentUnit === 'imperial' ? (temp - 32) * (5/9) : temp;
    let windMs = currentUnit === 'imperial' ? wind * 0.44704 : wind;

    if (tempC < 5) html += `<i class="fas fa-mitten" title="Gloves"></i> <i class="fas fa-hat-winter" title="Beanie"></i> <i class="fas fa-vest" title="Heavy Coat"></i>`;
    else if (tempC < 15) html += `<i class="fas fa-shirt-long-sleeve" title="Jacket"></i> <i class="fas fa-socks" title="Warm Socks"></i>`;
    else if (tempC < 25) html += `<i class="fas fa-tshirt" title="T-Shirt"></i> <i class="fas fa-shoe-prints" title="Sneakers"></i>`;
    else html += `<i class="fas fa-tshirt" title="Light Clothes"></i> <i class="fas fa-glasses" title="Sunglasses"></i> <i class="fas fa-bottle-water" title="Water"></i>`;

    // Rain logic (OpenWeather IDs 200-531 indicate rain/drizzle/thunder)
    if (weatherId >= 200 && weatherId <= 531) html += ` <i class="fas fa-umbrella text-blue" title="Umbrella"></i>`;
    
    // Wind logic
    if (windMs > 8) html += ` <i class="fas fa-wind" title="Windbreaker"></i>`;

    elements.outfitBox.innerHTML = html;
}

function getWindDirection(deg) {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return directions[Math.round(deg / 45) % 8];
}

function hydrateMainUI(current) {
    const speedSymbol = currentUnit === 'metric' ? 'm/s' : 'mph';
    const windDir = getWindDirection(current.wind.deg);

    elements.cityName.textContent = current.name;
    elements.temperature.textContent = `${Math.round(current.main.temp)}°`;
    elements.description.textContent = current.weather[0].description;
    elements.highTemp.textContent = `${Math.round(current.main.temp_max)}°`;
    elements.lowTemp.textContent = `${Math.round(current.main.temp_min)}°`;
    elements.weatherIcon.src = `https://openweathermap.org/img/wn/${current.weather[0].icon}@2x.png`;
    elements.weatherIcon.style.display = "block";

    elements.humidityVal.textContent = `${current.main.humidity}%`;
    elements.windVal.textContent = `${Math.round(current.wind.speed)} ${speedSymbol} ${windDir}`;
    elements.visibilityVal.textContent = `${(current.visibility / 1000).toFixed(1)} km`;
    elements.sunriseVal.textContent = formatUNIXTime(current.sys.sunrise, current.timezone);
    elements.sunsetVal.textContent = formatUNIXTime(current.sys.sunset, current.timezone);

    if (favorites.includes(current.name)) elements.favoriteBtn.querySelector('i').className = "fas fa-star active";
    else elements.favoriteBtn.querySelector('i').className = "far fa-star";
}

function hydrateForecastUI(forecast) {
    const segments = forecast.list.slice(0, 8);
    const hourlyLabels = segments.map(s => new Date(s.dt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    const hourlyTemps = segments.map(s => Math.round(s.main.temp));
    const hourlyRainChances = segments.map(s => Math.round((s.pop || 0) * 100)); 
    
    renderMixedAnalyticsChart(hourlyLabels, hourlyTemps, hourlyRainChances);

    elements.forecastTrack.innerHTML = '';
    const midDayLines = forecast.list.filter(f => f.dt_txt.includes("12:00:00"));
    
    midDayLines.forEach(line => {
        const title = new Date(line.dt * 1000).toLocaleDateString('en-US', { weekday: 'short' });
        const detailedDescription = line.weather[0].description;
        const rainChance = Math.round((line.pop || 0) * 100);
        const row = document.createElement('div');
        row.classList.add('forecast-row');
        row.innerHTML = `
            <div class="day-title">${title}</div>
            <div class="condition-badge">${detailedDescription}</div>
            <img src="https://openweathermap.org/img/wn/${line.weather[0].icon}.png" alt="">
            <div class="rain-chance"><i class="fas fa-droplet"></i> ${rainChance}%</div>
            <div class="range-block">${Math.round(line.main.temp)}°</div>
        `;
        elements.forecastTrack.appendChild(row);
    });
}

function processAQI(aqiValue) {
    const aqiMap = { 1: { desc: "Good", cls: "aqi-1" }, 2: { desc: "Fair", cls: "aqi-2" }, 3: { desc: "Moderate", cls: "aqi-3" }, 4: { desc: "Poor", cls: "aqi-4" }, 5: { desc: "Hazardous", cls: "aqi-5" } };
    const currentAQI = aqiMap[aqiValue] || { desc: "Unknown", cls: "" };
    elements.aqiVal.textContent = aqiValue;
    elements.aqiDesc.textContent = currentAQI.desc;
    elements.aqiCard.className = `pro-card mini-card aqi-card ${currentAQI.cls}`;
}

function evaluateMeteorologicalHazards(current, forecast) {
    const id = current.weather[0].id;
    let hazardMessage = "";
    if (id >= 200 && id <= 232) hazardMessage = "Severe Thunderstorm Warning active. Seek shelter.";
    else if (id >= 502 && id <= 504) hazardMessage = "Heavy Torrential Downpour. Flash flood warnings active.";
    else if (id === 711) hazardMessage = "Wildfire Smoke Warning. Reduce exposure.";
    else if (current.wind.speed > 15) hazardMessage = "High Wind Advisory in effect.";

    if (hazardMessage) {
        elements.alertMessage.textContent = hazardMessage;
        elements.weatherAlert.style.display = "flex";
        document.getElementById('lifestyleAdvice').textContent = `⚠️ HAZARD PROTOCOL: ${hazardMessage}`;
    } else {
        elements.weatherAlert.style.display = "none";
        document.getElementById('lifestyleAdvice').textContent = "Atmospheric conditions are stable. Enjoy your day.";
    }
}

function renderMixedAnalyticsChart(labels, temps, rains) {
    const ctx = document.getElementById('tempChart').getContext('2d');
    if (chartInstance) chartInstance.destroy();
    const minT = Math.min(...temps) - 4;
    const maxT = Math.max(...temps) + 8;
    chartInstance = new Chart(ctx, {
        data: {
            labels: labels,
            datasets: [
                { type: 'line', label: 'Temperature', data: temps, borderColor: '#ffffff', backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 3, tension: 0.4, pointRadius: 3, fill: true, yAxisID: 'y' },
                { type: 'bar', label: 'Rain Chance %', data: rains, backgroundColor: 'rgba(56, 189, 248, 0.5)', borderRadius: 5, barThickness: 14, yAxisID: 'y1' }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
            scales: { x: { ticks: { color: 'rgba(255,255,255,0.7)', font: { size: 10 } }, grid: { display: false } }, y: { display: false, min: minT, max: maxT }, y1: { display: false, min: 0, max: 200, position: 'right' } }
        }
    });
}

function renderGeographicMap(lat, lon, cityName) {
    if (!mapInstance) {
        mapInstance = L.map('radarMap', { zoomControl: false, attributionControl: false }).setView([lat, lon], 8);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 19 }).addTo(mapInstance);
    } else { mapInstance.setView([lat, lon], 8); }
    if (mapMarker) mapInstance.removeLayer(mapMarker);
    mapMarker = L.marker([lat, lon]).addTo(mapInstance).bindPopup(`<b>${cityName}</b>`).openPopup();
    if (precipitationLayer) mapInstance.removeLayer(precipitationLayer);
    precipitationLayer = L.tileLayer(`https://tile.openweathermap.org/map/precipitation_new/{z}/{x}/{y}.png?appid=${apiKey}`, { opacity: 0.7, maxZoom: 19 }).addTo(mapInstance);
}

function toggleFavoriteState() {
    const activeCity = elements.cityName.textContent;
    if (!activeCity || activeCity === "Loading..." || activeCity === "Location Error") return;
    if (favorites.includes(activeCity)) favorites = favorites.filter(c => c !== activeCity);
    else favorites.push(activeCity);
    localStorage.setItem('apexWeatherFavs', JSON.stringify(favorites));
    renderFavoritesBar();
    triggerQuery(activeCity);
}

function renderFavoritesBar() {
    elements.savedCities.innerHTML = '';
    favorites.forEach(city => {
        const pill = document.createElement('div');
        pill.classList.add('city-pill');
        pill.innerHTML = `<i class="fas fa-star text-orange"></i> ${city}`;
        pill.addEventListener('click', () => triggerQuery(city));
        elements.savedCities.appendChild(pill);
    });
}

function formatUNIXTime(unixTimestamp, timezoneOffsetSeconds) {
    const date = new Date((unixTimestamp + timezoneOffsetSeconds) * 1000);
    return date.toUTCString().substring(17, 22);
}

function routeAmbientVideo(condition) {
    let url = 'https://www.w3schools.com/html/mov_bbb.mp4'; 
    if (condition.toLowerCase().includes('cloud') || condition.toLowerCase().includes('rain') || condition.toLowerCase().includes('storm')) {
        url = 'https://media.w3.org/2010/05/sintel/trailer.mp4'; 
    }
    if (elements.bgVideo.src !== url) {
        elements.bgVideo.src = url;
        elements.bgVideo.load(); 
        elements.bgVideo.play().catch(e => console.warn("Browser prevented autoplay:", e));
    }
}