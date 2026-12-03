/**
 * Public site behaviour (no dependency, no build).
 *
 * Carousels ([data-arashiyama-carousel]): when the slides do not fit (smartphone),
 * the track becomes a swipe area where each slide snaps to the middle, and dots are shown:
 * the active dot follows the scroll, a click on a dot goes to its slide,
 * arrow keys work when the track has focus. When everything fits, no dots.
 */
( function () {
	'use strict';

	function initCarousel( root ) {
		var track = root.querySelector( '.arashiyama-carousel__track' );
		var dotsBox = root.querySelector( '.arashiyama-carousel__dots' );
		if ( ! track || ! dotsBox ) {
			return;
		}
		var slides = Array.prototype.slice.call( track.children );
		if ( slides.length < 2 ) {
			return;
		}

		var dots = slides.map( function ( slide, i ) {
			var b = document.createElement( 'button' );
			b.type = 'button';
			b.className = 'arashiyama-carousel__dot';
			b.setAttribute( 'aria-label', ( i + 1 ) + ' / ' + slides.length );
			b.addEventListener( 'click', function () {
				go( i );
			} );
			dotsBox.appendChild( b );
			return b;
		} );

		// Center of a slide, in track scroll coordinates.
		function center( slide ) {
			return slide.offsetLeft - track.offsetLeft + slide.offsetWidth / 2;
		}

		// Active slide: the one closest to the middle of the track (slides snap to the middle).
		function current() {
			var mid = track.scrollLeft + track.clientWidth / 2;
			var best = 0;
			var bestDist = Infinity;
			slides.forEach( function ( slide, i ) {
				var dist = Math.abs( center( slide ) - mid );
				if ( dist < bestDist ) {
					bestDist = dist;
					best = i;
				}
			} );
			return best;
		}

		function update() {
			var active = current();
			dots.forEach( function ( d, i ) {
				d.setAttribute( 'aria-current', i === active ? 'true' : 'false' );
			} );
		}

		function go( i ) {
			var i2 = Math.max( 0, Math.min( slides.length - 1, i ) );
			var reduce = window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
			track.scrollTo( { left: center( slides[ i2 ] ) - track.clientWidth / 2, behavior: reduce ? 'auto' : 'smooth' } );
		}

		function layout() {
			var scrollable = track.scrollWidth > track.clientWidth + 2;
			root.classList.toggle( 'is-scrollable', scrollable );
			dotsBox.hidden = ! scrollable;
			update();
		}

		var ticking = false;
		track.addEventListener( 'scroll', function () {
			if ( ! ticking ) {
				ticking = true;
				window.requestAnimationFrame( function () {
					update();
					ticking = false;
				} );
			}
		}, { passive: true } );

		track.addEventListener( 'keydown', function ( e ) {
			if ( 'ArrowRight' === e.key || 'ArrowLeft' === e.key ) {
				e.preventDefault();
				go( current() + ( 'ArrowRight' === e.key ? 1 : -1 ) );
			}
		} );

		if ( 'ResizeObserver' in window ) {
			new ResizeObserver( layout ).observe( track );
		} else {
			window.addEventListener( 'resize', layout );
		}
		// Images change the track width once loaded.
		Array.prototype.forEach.call( track.querySelectorAll( 'img' ), function ( img ) {
			if ( ! img.complete ) {
				img.addEventListener( 'load', layout, { once: true } );
			}
		} );
		layout();
	}

	/*
	 * Scroll reveals (styles: site.css › Scroll reveals). Only when the head script has set
	 * html.arashiyama-motion (inc/setup.php: motion allowed). Blocks entering the screen
	 * together appear one after the other.
	 */
	var REVEALS = [
		[ '.arashiyama-intro__heading', '' ],
		[ '.arashiyama-intro__card', 'pop' ],
		[ '.arashiyama-intro__download', '' ],
		[ '.arashiyama-intro__stores', '' ],
		[ '.arashiyama-intro__note', 'fade' ],
		[ '.arashiyama-reasons__head', '' ],
		[ '.arashiyama-reason__num', 'zoom' ],
		[ '.arashiyama-carousel__track', 'zoom' ],
		[ '.arashiyama-reason__title', '' ],
		[ '.arashiyama-reason__points', '' ],
		[ '.arashiyama-reason__spots-title', 'zoom' ],
		[ '.arashiyama-spot', 'pop' ],
		[ '.arashiyama-navigator__intro-text', '' ],
		[ '.arashiyama-navigator__portrait', 'zoom' ],
		[ '.arashiyama-navigator__who', '' ],
		[ '.arashiyama-navigator__card', '' ],
		[ '.arashiyama-navigator__figure', 'zoom' ],
		[ '.arashiyama-navigator__profile', 'fade' ],
		[ '.arashiyama-preserve__title', '' ],
		[ '.arashiyama-preserve__text', '' ],
		[ '.arashiyama-preserve__partner', '' ]
	];

	function initReveals() {
		window.arashiyamaReveal = true;
		var root = document.documentElement;
		if ( ! root.classList.contains( 'arashiyama-motion' ) ) {
			return;
		}
		var els = [];
		REVEALS.forEach( function ( r ) {
			Array.prototype.forEach.call( document.querySelectorAll( r[ 0 ] ), function ( el ) {
				el.setAttribute( 'data-reveal', r[ 1 ] );
				els.push( el );
			} );
		} );
		if ( ! ( 'IntersectionObserver' in window ) ) {
			root.classList.remove( 'arashiyama-motion' );
			return;
		}
		var io = new IntersectionObserver( function ( entries ) {
			var shown = entries.filter( function ( e ) {
				return e.isIntersecting;
			} ).map( function ( e ) {
				return e.target;
			} );
			// Document order, then staggered (cards popping one by one: longer step).
			shown.sort( function ( a, b ) {
				return a.compareDocumentPosition( b ) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
			} );
			shown.forEach( function ( el, i ) {
				var step = 'pop' === el.getAttribute( 'data-reveal' ) ? 0.16 : 0.09;
				el.style.setProperty( '--reveal-delay', Math.min( i, 6 ) * step + 's' );
				el.classList.add( 'is-revealed' );
				io.unobserve( el );
			} );
		}, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 } );
		els.forEach( function ( el ) {
			io.observe( el );
		} );
	}

	function init() {
		Array.prototype.forEach.call( document.querySelectorAll( '[data-arashiyama-carousel]' ), initCarousel );
		initReveals();
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
}() );
