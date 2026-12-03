/**
 * Reading pages (About…): the painted landscapes behind the text change on a slow,
 * steady rhythm (crossfade every 7 s), independent of scrolling.
 * Coming from a « Read more », the first landscape is the one of that section.
 */
( () => {
	const scenery = document.querySelector( '.en-scenery' );
	if ( ! scenery ) {
		return;
	}
	const images = [ ...scenery.querySelectorAll( 'img' ) ];
	// Section anchor → first landscape (0 departure, 1 spring, 2 summer, 3 autumn, 4 winter).
	const SCENE = { guide: 1, locations: 2, access: 0, voices: 3, stamps: 4, preserve: 0 };
	const EVERY = 7000;
	let shown = -1;

	function show( i ) {
		if ( i === shown || ! images[ i ] ) {
			return;
		}
		shown = i;
		images.forEach( ( img, j ) => img.classList.toggle( 'is-on', j === i ) );
	}

	const target = location.hash.slice( 1 );
	scenery.classList.add( 'is-instant' );
	show( target in SCENE ? SCENE[ target ] : 0 );
	requestAnimationFrame( () => requestAnimationFrame( () => scenery.classList.remove( 'is-instant' ) ) );

	if ( images.length < 2 || window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ) {
		return;
	}
	window.setInterval( () => {
		if ( ! document.hidden ) {
			show( ( shown + 1 ) % images.length );
		}
	}, EVERY );
} )();
