/**
 * English download page (#get-the-guide), from the demo `store.js`:
 * on an iPhone / iPad or an Android phone, open the matching store directly.
 * Store URLs: Company information (inc/render-en.php).
 */
( function () {
	'use strict';

	const ua = navigator.userAgent;
	let store = null;
	if ( /Android/i.test( ua ) ) {
		store = 'android';
	} else if ( /iPhone|iPad|iPod/i.test( ua ) || ( navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1 ) ) {
		store = 'apple';
	}
	const link = store ? document.getElementById( 'store-' + store ) : null;
	if ( link && link.href ) {
		location.replace( link.href );
	}
}() );
