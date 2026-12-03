<?php
/**
 * Daily horoscope by day of birth.
 *
 * @package Gypsy_Tarot
 */

$horo_data = gypsy_tarot_get_horoscope_data();
$horo_days = gypsy_tarot_horoscope_days();
get_header();
?>
<main id="main-content" class="dream-page lekded-page horo-page">
	<?php if ( ! is_wp_error( $horo_data ) && gypsy_tarot_horoscope_today() !== $horo_data['date'] ) : ?>
		<p class="lekded-disclaimer" id="horo-updating">กำลังอัปเดตดวงวันนี้…</p>
	<?php endif; ?>
	<section class="dream-hero" aria-labelledby="info-title">
		<p class="eyebrow">ดูแม่นๆ (Doomanman.com)</p>
		<h1 id="info-title" data-i18n="horoTitle">ดวงวันนี้</h1>
		<?php if ( ! is_wp_error( $horo_data ) ) : ?>
			<p><?php echo esc_html( gypsy_tarot_horoscope_format_date( $horo_data['date'] ) ); ?></p>
		<?php endif; ?>
	</section>

	<section class="dream-lookup" aria-label="ดวงวันนี้">
		<div class="dream-inner info-content horo-content">
			<?php if ( is_wp_error( $horo_data ) ) : ?>
				<p class="lekded-error" role="alert"><?php echo esc_html( $horo_data->get_error_message() ); ?></p>
				<?php if ( current_user_can( 'manage_options' ) ) : ?>
					<p class="lekded-error">Admin debug: <?php echo esc_html( get_transient( 'gypsy_tarot_horoscope_last_error' ) ?: 'no error recorded (cooldown active or no attempt yet; see GYPSY_TAROT_API_BASE)' ); ?> | API base: <?php echo esc_html( defined( 'GYPSY_TAROT_API_BASE' ) ? GYPSY_TAROT_API_BASE : 'not defined' ); ?></p>
				<?php endif; ?>
			<?php else : ?>
				<div class="horo-grid">
					<?php foreach ( $horo_days as $key => $label ) : ?>
						<?php
						if ( empty( $horo_data['days'][ $key ] ) ) {
							continue;
						}
						$d = $horo_data['days'][ $key ];
						?>
						<article class="horo-card">
							<h2>คนเกิด<?php echo esc_html( $label ); ?></h2>
							<p><?php echo esc_html( $d['overall'] ); ?></p>
							<?php if ( ! empty( $d['love'] ) ) : ?>
								<p><strong data-i18n="horoLove">ความรัก:</strong> <?php echo esc_html( $d['love'] ); ?></p>
							<?php endif; ?>
							<?php if ( ! empty( $d['work'] ) ) : ?>
								<p><strong data-i18n="horoWork">การงาน/การเงิน:</strong> <?php echo esc_html( $d['work'] ); ?></p>
							<?php endif; ?>
							<p class="horo-lucky">
								<span><span data-i18n="horoColor">สีมงคล</span>: <?php echo esc_html( $d['lucky_color'] ); ?></span>
								<span><span data-i18n="horoNumber">เลขมงคล</span>: <?php echo esc_html( $d['lucky_number'] ); ?></span>
							</p>
						</article>
					<?php endforeach; ?>
				</div>
				<p class="lekded-disclaimer" data-i18n="horoDisclaimer">ดวงรายวันสร้างโดย AI เพื่อความบันเทิงและการสะท้อนความคิดเท่านั้น ไม่ใช่คำแนะนำจากผู้เชี่ยวชาญ</p>
			<?php endif; ?>
		</div>
	</section>
</main>
<?php
get_footer();
