<?php
/**
 * Thailand weather forecast.
 *
 * @package Gypsy_Tarot
 */
get_header();
?>
<main id="main-content" class="dream-page weather-page">
	<svg class="weather-icon-defs" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
		<defs>
			<g id="weather-shape-sun" fill="none" stroke="#f4c86a" stroke-width="2.5" stroke-linecap="round">
				<circle cx="24" cy="24" r="8" fill="#f4c86a" fill-opacity=".2"/>
				<path d="M24 3v5M24 40v5M3 24h5M40 24h5M9 9l4 4M35 35l4 4M39 9l-4 4M13 35l-4 4"/>
			</g>
			<path id="weather-shape-cloud" d="M12 32h24a8 8 0 0 0 0-16 12 12 0 0 0-23-1 8.5 8.5 0 0 0-1 17Z" fill="#c6bfdc" stroke="#eee9fa" stroke-width="2" stroke-linejoin="round"/>
			<symbol id="weather-icon-clear" viewBox="0 0 48 48"><use href="#weather-shape-sun"/></symbol>
			<symbol id="weather-icon-partly-cloudy" viewBox="0 0 48 48">
				<use href="#weather-shape-sun" transform="translate(9 -4) scale(.7)"/>
				<use href="#weather-shape-cloud" transform="translate(-2 9) scale(.9)"/>
			</symbol>
			<symbol id="weather-icon-cloudy" viewBox="0 0 48 48"><use href="#weather-shape-cloud" transform="translate(0 3)"/></symbol>
			<symbol id="weather-icon-fog" viewBox="0 0 48 48">
				<use href="#weather-shape-cloud" transform="translate(3 -5) scale(.85)"/>
				<path d="M7 32h34M11 38h26M16 43h16" fill="none" stroke="#c6bfdc" stroke-width="2.5" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-drizzle" viewBox="0 0 48 48">
				<use href="#weather-shape-cloud" transform="translate(3 -5) scale(.85)"/>
				<path d="M16 34v2M24 37v2M32 34v2" fill="none" stroke="#7ed3f0" stroke-width="3" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-rain" viewBox="0 0 48 48">
				<use href="#weather-shape-cloud" transform="translate(3 -5) scale(.85)"/>
				<path d="m17 33-3 6m12-6-3 6m12-6-3 6" fill="none" stroke="#7ed3f0" stroke-width="2.5" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-snow" viewBox="0 0 48 48">
				<use href="#weather-shape-cloud" transform="translate(3 -5) scale(.85)"/>
				<path d="M15 33v8m-4-4h8m10-4v8m-4-4h8" fill="none" stroke="#a9e3f5" stroke-width="2" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-showers" viewBox="0 0 48 48">
				<use href="#weather-shape-sun" transform="translate(12 -5) scale(.6)"/>
				<use href="#weather-shape-cloud" transform="translate(1 1) scale(.85)"/>
				<path d="m15 35-3 6m12-6-3 6m12-6-3 6" fill="none" stroke="#7ed3f0" stroke-width="2.5" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-snow-showers" viewBox="0 0 48 48">
				<use href="#weather-shape-sun" transform="translate(12 -5) scale(.6)"/>
				<use href="#weather-shape-cloud" transform="translate(1 1) scale(.85)"/>
				<path d="M14 34v8m-4-4h8m10-4v8m-4-4h8" fill="none" stroke="#a9e3f5" stroke-width="2" stroke-linecap="round"/>
			</symbol>
			<symbol id="weather-icon-storm" viewBox="0 0 48 48">
				<use href="#weather-shape-cloud" transform="translate(3 -5) scale(.85)"/>
				<path d="m25 28-7 11h6l-2 7 9-12h-6l3-6Z" fill="#f4c86a" stroke="#f4c86a" stroke-linejoin="round"/>
			</symbol>
			<symbol id="weather-icon-unknown" viewBox="0 0 48 48">
				<circle cx="24" cy="24" r="18" fill="none" stroke="#c6bfdc" stroke-width="2.5"/>
				<path d="M19 18a5 5 0 1 1 7 4.6c-2 .9-2 2-2 4.4M24 33v1" fill="none" stroke="#eee9fa" stroke-width="2.5" stroke-linecap="round"/>
			</symbol>
		</defs>
	</svg>
	<section class="dream-hero" aria-labelledby="info-title">
		<p class="eyebrow">ดูแม่นๆ (Doomanman.com)</p>
		<h1 id="info-title" data-i18n="weatherTitle">พยากรณ์อากาศประเทศไทย</h1>
		<p data-i18n="weatherIntro">เลือกหมุดบนแผนที่หรือเลือกพื้นที่เพื่อดูพยากรณ์วันนี้และอีก 7 วัน</p>
	</section>
	<section class="dream-lookup">
		<div class="dream-inner weather-layout">
			<div class="weather-map-column">
				<div class="weather-map">
					<!-- Thailand boundary: Natural Earth, public domain. -->
					<svg viewBox="97 -21 9 16" aria-hidden="true">
						<path transform="scale(1 -1)" d="M105.218777 14.273212 L104.281418 14.416743 102.988422 14.225721 102.348099 13.394247 102.584932 12.186595 101.687158 12.64574 100.83181 12.627085 100.978467 13.412722 100.097797 13.406856 100.018733 12.307001 99.478921 10.846367 99.153772 9.963061 99.222399 9.239255 99.873832 9.207862 100.279647 8.295153 100.459274 7.429573 101.017328 6.856869 101.623079 6.740622 102.141187 6.221636 101.814282 5.810808 101.154219 5.691384 101.075516 6.204867 100.259596 6.642825 100.085757 6.464489 99.690691 6.848213 99.519642 7.343454 98.988253 7.907993 98.503786 8.382305 98.339662 7.794512 98.150009 8.350007 98.25915 8.973923 98.553551 9.93296 99.038121 10.960546 99.587286 11.892763 99.196354 12.804748 99.212012 13.269294 99.097755 13.827503 98.430819 14.622028 98.192074 15.123703 98.537376 15.308497 98.903348 16.177824 98.493761 16.837836 97.859123 17.567946 97.375896 18.445438 97.797783 18.62708 98.253724 19.708203 98.959676 19.752981 99.543309 20.186598 100.115988 20.41785 100.548881 20.109238 100.606294 19.508344 101.282015 19.462585 101.035931 18.408928 101.059548 17.512497 102.113592 18.109102 102.413005 17.932782 102.998706 17.961695 103.200192 18.309632 103.956477 18.240954 104.716947 17.428859 104.779321 16.441865 105.589039 15.570316 105.544338 14.723934 Z"/>
						<line x1="100.9847" y1="-13.3611" x2="101.41" y2="-14.44" stroke="#e2b965" stroke-width=".04"/>
					</svg>
					<button type="button" class="weather-marker" style="left:39%;top:45.3%" data-location="bangkok" aria-label="Bangkok">1</button>
					<button type="button" class="weather-marker" style="left:34.9%;top:33.1%" data-location="central" aria-label="Central">2</button>
					<button type="button" class="weather-marker" style="left:22.1%;top:13.8%" data-location="northern" aria-label="Northern">3</button>
					<button type="button" class="weather-marker" style="left:23.6%;top:25.7%" data-location="tak" aria-label="Tak">4</button>
					<button type="button" class="weather-marker" style="left:36.3%;top:26.1%" data-location="phitsanulok" aria-label="Phitsanulok">5</button>
					<button type="button" class="weather-marker" style="left:64.7%;top:28.5%" data-location="northeastern" aria-label="Northeastern">6</button>
					<button type="button" class="weather-marker" style="left:87.2%;top:36%" data-location="ubon" aria-label="Ubon Ratchathani">7</button>
					<button type="button" class="weather-marker" style="left:86.4%;top:22.4%" data-location="nakhonphanom" aria-label="Nakhon Phanom">8</button>
					<button type="button" class="weather-marker" style="left:56.7%;top:52.4%" data-location="eastern" aria-label="Eastern">9</button>
					<button type="button" class="weather-marker" style="left:49%;top:41%" data-location="chonburi" aria-label="Chonburi">10</button>
					<button type="button" class="weather-marker" style="left:25.8%;top:74.1%" data-location="southern" aria-label="Southern">11</button>
					<button type="button" class="weather-marker" style="left:24.2%;top:65.7%" data-location="chumphon" aria-label="Chumphon">12</button>
					<button type="button" class="weather-marker" style="left:39.9%;top:86.3%" data-location="songkhla" aria-label="Songkhla">13</button>
					<button type="button" class="weather-marker" style="left:15.5%;top:82%" data-location="phuket" aria-label="Phuket">14</button>
				</div>
				<div class="weather-locations" aria-label="Locations">
					<button type="button" data-location="bangkok">1 · กรุงเทพฯ</button>
					<button type="button" data-location="central">2 · ภาคกลาง</button>
					<button type="button" data-location="northern">3 · ภาคเหนือ</button>
					<button type="button" data-location="tak">4 · ภาคเหนือ · ตาก</button>
					<button type="button" data-location="phitsanulok">5 · ภาคเหนือ · พิษณุโลก</button>
					<button type="button" data-location="northeastern">6 · ภาคตะวันออกเฉียงเหนือ</button>
					<button type="button" data-location="ubon">7 · ภาคตะวันออกเฉียงเหนือ · อุบลราชธานี</button>
					<button type="button" data-location="nakhonphanom">8 · ภาคตะวันออกเฉียงเหนือ · นครพนม</button>
					<button type="button" data-location="eastern">9 · ภาคตะวันออก</button>
					<button type="button" data-location="chonburi">10 · ภาคตะวันออก · ชลบุรี</button>
					<button type="button" data-location="southern">11 · ภาคใต้</button>
					<button type="button" data-location="chumphon">12 · ภาคใต้ · ชุมพร</button>
					<button type="button" data-location="songkhla">13 · ภาคใต้ · สงขลา</button>
					<button type="button" data-location="phuket">14 · ภาคใต้ · ภูเก็ต</button>
				</div>
			</div>
			<div class="weather-results" aria-live="polite" aria-busy="false">
				<noscript>กรุณาเปิดใช้งาน JavaScript เพื่อดูพยากรณ์อากาศ / Please enable JavaScript to view the forecast.</noscript>
				<p id="weather-status"></p>
				<div id="weather-forecast" hidden>
					<h2 id="weather-location"></h2>
					<p id="weather-updated"></p>
					<p id="weather-summary"></p>
					<div id="weather-days" class="weather-days"></div>
				</div>
				<section class="weather-ask" aria-labelledby="weather-ask-title">
					<h3 id="weather-ask-title" data-i18n="weatherAskTitle">ถามคำถามเกี่ยวกับอากาศ</h3>
					<p data-i18n="weatherAskHint">ถามเรื่องอากาศได้ทั่วโลก หากไม่ระบุสถานที่จะใช้พื้นที่ที่เลือกบนแผนที่ คำถามส่งไปยัง Groq ชื่อสถานที่ส่งไปยัง Open-Meteo และอาจส่งไปยัง Photon โดย Komoot โปรดอย่าใส่ข้อมูลส่วนตัว</p>
					<form id="weather-question-form">
						<label for="weather-question" data-i18n="weatherAskLabel">คำถามของคุณ</label>
						<textarea id="weather-question" name="question" rows="3" maxlength="600" required></textarea>
						<button class="primary-button" id="weather-question-submit" type="submit" data-i18n="weatherAskButton">ถามคำถาม</button>
					</form>
					<div id="weather-answer" role="status" aria-live="polite" aria-busy="false"></div>
				</section>
				<p class="dream-disclaimer" data-i18n="weatherNote">ข้อมูลแสดงสภาพอากาศของเมืองตัวแทน ไม่ใช่ทุกพื้นที่ในภูมิภาค ตรวจสอบประกาศทางการก่อนเดินทาง</p>
				<p class="dream-disclaimer" data-i18n="weatherSource">ข้อมูลพยากรณ์: Open-Meteo · สรุปโดย Groq AI · เวลาไทย</p>
				<p><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> · <a href="https://www.tmd.go.th/" target="_blank" rel="noopener noreferrer">Thai Meteorological Department</a></p>
			</div>
		</div>
	</section>
</main>
<?php get_footer(); ?>
