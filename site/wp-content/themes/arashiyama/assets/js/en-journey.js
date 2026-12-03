/**
 * English home — seasonal journey (#journey).
 * Markup: inc/render-en.php › arashiyama_render_en_journey(); artwork: assets/en/;
 * styles: assets/css/en.css.
 *
 * As in the demo walk.html, the page scrolls normally: a tall track pins the stage and the
 * scroll position IS the position on the journey (no clock). The camera does not move: each
 * landscape is a still frame.
 *
 * The journey is a list of beats (see « Plan »):
 *   opening → for each landscape: [season change] → the board of its first stop appears →
 *   the traveller walks across the whole frame, from the left edge out past the right edge →
 *   … → closing. With two stops in one landscape, she walks in to the middle, then the
 *   scenery scrolls while she walks on the spot (the path and the boards at her pace, the
 *   far landscape slower) and brings the next board in, then she walks out on the right.
 * Each stop is one information board (text and app screen together), planted by the path:
 * she walks in front of it.
 * At a season change a foreground piece sweeps right → left in front of everything: the
 * content of the old stop disappears behind it, the next landscape is revealed behind it.
 * The traveller's pose is chosen from the distance walked (measured planted foot of each
 * pose), so the feet follow the path whatever the scroll speed.
 * The particles fall on their own clock: the scroll does not move them.
 */
( function () {
	'use strict';

	const stage = document.querySelector( '.en-stage' );
	if ( ! stage ) {
		return;
	}

	/* ------------------------------------------------------------ Settings */
	const GROUND = 0.88;         // Feet line, as a fraction of the landscape height (each scene may set data-ground).
	const CHAR = 0.31;           // Walker frame height, as a fraction of the landscape image height.
	const BOAT = 0.26;           // Boat image height, idem.
	const SCENE_W = 1.192;       // Landscape width, in screen widths (crop of the paintings).
	const BEAT = 72;             // Scroll length of one beat (svh).
	const BEATS = {
		hold: 0.6,    // Opening, still.
		leave: 1,     // Opening title fades, the traveller walks out, the first landscape fades in.
		wipe: 1.1,    // Season change (foreground piece).
		walk: 1.8,    // The traveller crosses the frame (one stop).
		enter: 1,     // Several stops: she walks in to the middle…
		pan: 1.4,     // … the scenery scrolls to the next board (once per extra stop)…
		exit: 1,      // … she walks out on the right.
		close: 1.6,   // White veil, red dot, end panel.
	};
	const LOCK = { summer: 0.5, winter: 0.5 }; // Share of a pose's foot travel followed by the sprite.
	const SEASONS = [ 'spring', 'spring', 'summer', 'autumn', 'winter' ]; // By scene.
	const ARRIVE = 3200;         // Opening: the rickshaw's arrival from the left (ms).
	const intro = { t0: performance.now(), done: false };
	const PAN = 0.9;             // Scroll between two boards of one landscape, in screen widths…
	const pan = () => ( W < 760 ? 1.15 : PAN ); // … more on a phone (boards as wide as the screen).

	const reduced = matchMedia( '(prefers-reduced-motion: reduce)' );
	const notes = [ ...stage.querySelectorAll( '.en-note' ) ];
	const N = notes.length;
	const sceneOf = notes.map( ( n ) => Number( n.dataset.scene ) || 0 );
	const scenes = {};
	stage.querySelectorAll( '.en-scene' ).forEach( ( el ) => {
		scenes[ el.dataset.scene ] = {
			el,
			img: el.querySelector( 'img' ),
			strip: Number( el.dataset.strip ) || 0.82,
			canvas: el.querySelector( '.en-ground' ),
			tile: null, lastX: null, scale: 1, offX: 0, top: 0,
		};
	} );
	const occluders = {};
	stage.querySelectorAll( '.en-occluder-wrap' ).forEach( ( el ) => {
		occluders[ el.dataset.to ] = el;
	} );
	const corners = {};
	stage.querySelectorAll( '.en-corners' ).forEach( ( el ) => {
		corners[ el.dataset.season ] = el;
	} );
	const wash = stage.querySelector( '.en-hero-wash' );
	const cue = stage.querySelector( '.en-scroll-cue' );
	const flag = stage.querySelector( '.en-closing-flag' );
	const panel = stage.querySelector( '.en-end-panel' );
	const canvas = stage.querySelector( '.en-particles' );
	const propsLayer = stage.querySelector( '.en-props' );
	const groups = {};
	stage.querySelectorAll( '.en-prop-group' ).forEach( ( el ) => {
		groups[ el.dataset.stop ] = el;
	} );
	const railItems = [ ...stage.querySelectorAll( '.en-rail li' ) ];
	const rail = stage.querySelector( '.en-rail' );
	const track = stage.closest( '.en-track' );

	/* ------------------------------------------------------------ Helpers */
	const clamp = ( v, a = 0, b = 1 ) => Math.min( b, Math.max( a, v ) );
	const smooth = ( v ) => {
		const x = clamp( v );
		return x * x * ( 3 - 2 * x );
	};
	const lerp = ( a, b, k ) => a + ( b - a ) * k;
	const fmt = ( n ) => Math.round( n * 100 ) / 100;
	const DEG = 180 / Math.PI;

	/* ------------------------------------------------------------ Plan (beats) */
	const plan = [];
	let U = 0;
	function push( kind, len, extra ) {
		plan.push( Object.assign( { kind, u0: U, u1: U + len }, extra ) );
		U += len;
		return plan[ plan.length - 1 ];
	}
	push( 'hold', BEATS.hold, { scene: 0 } );
	if ( N > 1 ) {
		push( 'leave', BEATS.leave, { scene: 0, to: sceneOf[ 1 ] } );
	}
	const stopAt = [ 0 ];     // Position of each stop (keys, ?stop=).
	const fadeIn = [];        // When each stop's board appears…
	const fadeOut = [];       // … and when it leaves.
	// One crossing per landscape.
	const runs = [];
	for ( let i = 1; i < N; i++ ) {
		const run = runs[ runs.length - 1 ];
		if ( run && run.scene === sceneOf[ i ] ) {
			run.stops.push( i );
		} else {
			runs.push( { scene: sceneOf[ i ], stops: [ i ] } );
		}
	}
	const opening = plan.find( ( g ) => g.kind === 'leave' );
	runs.forEach( ( run, r ) => {
		// The boards of a landscape are already there behind the season change (the next
		// ones further along the path): revealed with the landscape, then she walks in.
		let reveal = opening;
		if ( r > 0 ) {
			const prev = runs[ r - 1 ];
			reveal = push( 'wipe', BEATS.wipe, { from: prev.scene, to: run.scene, scene: run.scene } );
			prev.stops.forEach( ( i ) => {
				fadeOut[ i ] = reveal;
			} );
		}
		run.stops.forEach( ( i ) => {
			fadeIn[ i ] = reveal;
		} );
		run.pans = [];
		if ( run.stops.length === 1 ) {
			const walk = push( 'walk', BEATS.walk, { scene: run.scene, run } );
			stopAt[ run.stops[ 0 ] ] = walk.u0 + BEATS.walk * 0.5;
			return;
		}
		stopAt[ run.stops[ 0 ] ] = push( 'enter', BEATS.enter, { scene: run.scene, run } ).u1;
		run.stops.slice( 1 ).forEach( ( i, j ) => {
			const pan = push( 'pan', BEATS.pan, { scene: run.scene, run, j } );
			run.pans.push( pan );
			stopAt[ i ] = pan.u1;
		} );
		push( 'exit', BEATS.exit, { scene: run.scene, run } );
	} );
	const closing = push( 'close', BEATS.close, { scene: sceneOf[ N - 1 ], run: runs[ runs.length - 1 ] } );
	if ( runs.length ) {
		runs[ runs.length - 1 ].stops.forEach( ( i ) => {
			fadeOut[ i ] = closing;
		} );
	}
	// The run (landscape) of each stop, and its rank in it.
	const runOf = [];
	runs.forEach( ( run ) => run.stops.forEach( ( i, j ) => {
		runOf[ i ] = { run, j };
	} ) );
	stopAt[ N ] = U;
	if ( track ) {
		track.style.height = 'calc(' + Math.round( U * BEAT + 100 ) + 'svh)';
	}
	function segAt( u ) {
		for ( const g of plan ) {
			if ( u < g.u1 ) {
				return g;
			}
		}
		return plan[ plan.length - 1 ];
	}
	const progress = ( g, u ) => clamp( ( u - g.u0 ) / ( g.u1 - g.u0 ) );

	/* ------------------------------------------------------------ Measures */
	let W = 0;
	let H = 0;
	let occW = 0;
	let shownH = 0;
	let topY = 0;
	let margin = 0;   // How far off the frame she starts and ends a crossing.
	const SCENE_OF = { spring: 1, summer: 2, autumn: 3, winter: 4 };
	// Feet line (px from the bottom) of the scene a season's traveller walks in.
	function groundFor( season ) {
		const scene = scenes[ SCENE_OF[ season ] ] || scenes[ 0 ];
		const g = scene ? Number( scene.el.dataset.ground ) || GROUND : GROUND;
		return H - ( topY + g * shownH );
	}

	function measure() {
		W = stage.clientWidth;
		H = stage.clientHeight;
		const img = ( scenes[ 0 ] && scenes[ 0 ].img ) || stage.querySelector( '.en-scene img' );
		const iw = ( img && ( img.naturalWidth || Number( img.getAttribute( 'width' ) ) ) ) || 1672;
		const ih = ( img && ( img.naturalHeight || Number( img.getAttribute( 'height' ) ) ) ) || 941;
		const scale = Math.max( W * SCENE_W / iw, H / ih );
		shownH = ih * scale;
		topY = ( H - shownH ) * 0.79; // object-position: center 79%.
		stage.style.setProperty( '--scene-w', ( SCENE_W * 100 ) + '%' );
		stage.style.setProperty( '--ground', Math.round( groundFor( 'spring' ) ) + 'px' );
		layoutGrounds();
		actors.forEach( ( a ) => sizeActor( a, shownH ) );
		margin = Math.max( ...actors.map( ( a ) => a.fw * a.s ) ) * 0.6 + 20;
		// Distance walked at the start of each beat (drives the poses).
		let d = 0;
		plan.forEach( ( g ) => {
			g.d0 = d;
			g.x0 = g.kind === 'leave' ? rest() : g.kind === 'exit' || g.kind === 'pan' ? W / 2 : -margin;
			g.dist = {
				walk: W + 2 * margin,
				leave: W - rest() + margin,
				enter: W / 2 + margin,
				exit: W / 2 + margin,
				pan: W * pan(),
			}[ g.kind ] || 0;
			d += g.dist;
		} );
		Object.values( scenes ).forEach( ( sc ) => {
			sc.pos = null;
		} );
		layoutStops();
		layoutHero();
		const anyOcc = Object.values( occluders )[ 0 ];
		occW = anyOcc ? anyOcc.offsetWidth : H * 0.7;
		if ( canvas ) {
			const dpr = Math.min( 2, window.devicePixelRatio || 1 );
			canvas.width = Math.round( W * dpr );
			canvas.height = Math.round( H * dpr );
			canvas.getContext( '2d' ).setTransform( dpr, 0, 0, dpr, 0, 0 );
		}
	}

	/* ------------------------------------------------------------ Travellers (painted sprite sheets) */
	const actors = [ ...stage.querySelectorAll( '.en-actor' ) ].map( ( el ) => {
		const d = el.dataset;
		const a = {
			el,
			season: d.season,
			cols: Number( d.cols ), frames: Number( d.frames ),
			fw: Number( d.fw ), fh: Number( d.fh ),
			foot: Number( d.foot ),
			poses: ( d.poses || '0' ).split( ',' ).map( Number ),
			cycle: Number( d.cycle ) || 1,
			lock: LOCK[ d.season ] || 0,
			free: d.free === '1', head: Number( d.head ) || 0.1,
			img: new Image(), overlay: null, ready: false, s: 1, frame: -1, y: 0,
		};
		if ( d.overlay ) {
			a.overlay = new Image();
			a.overlay.onload = () => {
				a.frame = -1;
			};
			a.overlay.src = d.overlay;
		}
		a.img.decoding = 'async';
		a.img.onload = () => {
			a.ready = true;
			a.frame = -1;
		};
		a.img.src = d.src;
		return a;
	} );
	const actorFor = ( season ) => actors.find( ( a ) => a.season === season ) || actors[ 0 ];

	function sizeActor( a, shown ) {
		const s = shown * ( a.free ? BOAT : CHAR ) / a.fh;
		a.s = s;
		const w = a.fw * s;
		const h = a.fh * s;
		const dpr = Math.min( 2, window.devicePixelRatio || 1 );
		a.el.width = Math.round( w * dpr );
		a.el.height = Math.round( h * dpr );
		a.el.style.width = w + 'px';
		a.el.style.height = h + 'px';
		// The sheet's feet line (or the boat's waterline) on the ground line.
		a.y = H - groundFor( a.season ) - ( a.foot + 1 ) * s;
		a.frame = -1;
	}
	const headOf = ( a ) => a.y + a.fh * a.s * a.head;

	function drawActor( a, frame ) {
		if ( ! a.ready || frame === a.frame ) {
			return;
		}
		a.frame = frame;
		const c = a.el.getContext( '2d' );
		c.clearRect( 0, 0, a.el.width, a.el.height );
		const x = ( frame % a.cols ) * a.fw;
		const y = Math.floor( frame / a.cols ) * a.fh;
		c.drawImage( a.img, x, y, a.fw, a.fh, 0, 0, a.el.width, a.el.height );
		if ( a.overlay && a.overlay.complete && a.overlay.naturalWidth ) {
			c.drawImage( a.overlay, x, y, a.fw, a.fh, 0, 0, a.el.width, a.el.height );
		}
	}

	// Pose for a distance walked (screen px): the pose whose planted foot is nearest, and the
	// remainder (sheet px) the sprite may follow so the foot stays on the path.
	function poseAt( a, dist ) {
		const u = ( ( ( dist / a.s ) % a.cycle ) + a.cycle ) % a.cycle;
		let best = 0;
		let rel = u;
		a.poses.forEach( ( p, i ) => {
			for ( const q of [ p, p - a.cycle, p + a.cycle ] ) {
				if ( Math.abs( u - q ) < Math.abs( rel ) ) {
					best = i;
					rel = u - q;
				}
			}
		} );
		return { frame: best, rel };
	}

	// Where the rickshaw waits on the opening screen: in the left third, clear of the
	// title, the button and the scroll cue (in the middle on a phone, see layoutHero).
	const rest = () => ( W < 760 ? W / 2 : W * 0.3 );

	// Where she is: x of her centre, distance walked, on screen or not.
	function walkerAt( u ) {
		const g = segAt( u );
		if ( g.kind === 'hold' ) {
			// Opening: the rickshaw arrives from the left and stops in the middle (once).
			const k = intro.done || reduced.matches ? 1 : 1 - Math.pow( 1 - clamp( ( performance.now() - intro.t0 ) / ARRIVE ), 2.2 );
			const x = lerp( -margin, rest(), k );
			return { x, d: x - rest(), on: true };
		}
		intro.done = true;
		if ( ! g.dist ) {
			return { x: -margin, d: g.d0, on: false };
		}
		const k = progress( g, u );
		const x = g.kind === 'pan' ? W / 2 : g.x0 + k * g.dist; // Pan: she walks on the spot.
		return { x, d: g.d0 + k * g.dist, on: x > -margin + 1 && x < W + margin - 1 };
	}

	/* ------------------------------------------------------------ Scrolling (landscapes with several stops)
	 * How far the path has scrolled in a run (px), and where the far landscape is: it glides
	 * over its extra width (SCENE_W) while the path moves by PAN screen widths per board. */
	function runScroll( run, u ) {
		let s = 0;
		if ( run ) {
			run.pans.forEach( ( p ) => {
				s += progress( p, u ) * W * pan();
			} );
		}
		return s;
	}
	function backdrop( run, s ) {
		const max = W * ( SCENE_W - 1 );
		if ( ! run || ! run.pans.length ) {
			return max / 2;
		}
		return max * s / ( run.pans.length * W * pan() );
	}

	/* Walking strip: the bottom band of each landscape (path, river, bridge deck), redrawn
	 * on a canvas so it can scroll at her pace while the far landscape glides slower. It
	 * repeats with a mirrored copy, so it never runs out; at rest it matches the painting. */
	function buildTile( sc ) {
		const img = sc.img;
		if ( ! img || ! img.naturalWidth ) {
			return;
		}
		const iw = img.naturalWidth;
		const ih = img.naturalHeight;
		const y0 = Math.floor( sc.strip * ih );
		const tile = document.createElement( 'canvas' );
		tile.width = iw * 2;
		tile.height = ih - y0;
		const c = tile.getContext( '2d' );
		c.drawImage( img, 0, y0, iw, ih - y0, 0, 0, iw, ih - y0 );
		c.save();
		c.translate( iw * 2, 0 );
		c.scale( -1, 1 );
		c.drawImage( img, 0, y0, iw, ih - y0, 0, 0, iw, ih - y0 );
		c.restore();
		sc.tile = tile;
		sc.lastX = null;
	}
	function layoutGrounds() {
		const dpr = Math.min( 2, window.devicePixelRatio || 1 );
		Object.values( scenes ).forEach( ( sc ) => {
			if ( ! sc.canvas || ! sc.img || ! sc.img.naturalWidth ) {
				return;
			}
			const iw = sc.img.naturalWidth;
			const ih = sc.img.naturalHeight;
			sc.scale = Math.max( W * SCENE_W / iw, H / ih );
			sc.offX = ( W * SCENE_W - iw * sc.scale ) / 2;
			sc.top = ( H - ih * sc.scale ) * 0.79 + sc.strip * ih * sc.scale;
			const h = Math.max( 1, H - sc.top );
			sc.canvas.style.top = sc.top + 'px';
			sc.canvas.style.height = h + 'px';
			sc.canvas.width = Math.round( W * dpr );
			sc.canvas.height = Math.round( h * dpr );
			sc.dpr = dpr;
			if ( ! sc.tile ) {
				buildTile( sc );
			}
			sc.lastX = null;
		} );
	}
	// Landscape at a scroll: far painting at `back`, walking strip at `back + s`.
	function placeScene( sc, back, s ) {
		const key = fmt( back ) + '|' + fmt( s );
		if ( sc.pos === key ) {
			return;
		}
		sc.pos = key;
		if ( sc.img ) {
			sc.img.style.transform = 'translate3d(' + fmt( -back ) + 'px,0,0)';
		}
		if ( ! sc.canvas || ! sc.tile ) {
			return;
		}
		// Phones (portrait): the band is badly framed, the painting stays still (mobile pass to do).
		const scroll = s > 0.5 && W >= 760;
		sc.canvas.style.visibility = scroll ? 'visible' : 'hidden';
		if ( ! scroll ) {
			return;
		}
		const c = sc.canvas.getContext( '2d' );
		const k = sc.scale * sc.dpr;
		const P = sc.tile.width * k;
		const h = sc.tile.height * k;
		let start = ( ( ( ( sc.offX - back - s ) * sc.dpr ) % P ) + P ) % P - P;
		c.clearRect( 0, 0, sc.canvas.width, sc.canvas.height );
		for ( ; start < sc.canvas.width; start += P ) {
			c.drawImage( sc.tile, start, 0, P, h );
		}
	}

	/* ------------------------------------------------------------ Stops: information boards
	 * One board per stop, as large as the frame allows between the header and the path,
	 * a little left or right of the centre in turn. Its legs go down to the far edge of the
	 * path: she walks in front of it. */
	const RAIL = 90;   // Kept clear on the right (season rail).
	// Bottom of the header's content (logo, menu), whatever its size.
	function headerBottom() {
		let b = 0;
		document.querySelectorAll( '.en-header .en-brand, .en-header .en-actions' ).forEach( ( el ) => {
			const r = el.getBoundingClientRect();
			if ( r.height ) {
				b = Math.max( b, r.bottom );
			}
		} );
		return b || 100;
	}
	// Opening screen: the title block stays above the rickshaw (moved up, then made a
	// little smaller if needed) and the scroll cue stays beside it, never under it.
	function layoutHero() {
		const hero = notes[ 0 ];
		const a = actorFor( 'spring' );
		if ( ! hero || ! a ) {
			return;
		}
		hero.style.top = '';
		hero.style.transform = '';
		const limit = headOf( a ) - 20;
		const h = hero.offsetHeight;
		if ( hero.offsetTop + h > limit ) {
			const top = Math.max( headerBottom() + 8, limit - h );
			hero.style.top = fmt( top ) + 'px';
			if ( top + h > limit ) {
				hero.style.transformOrigin = '50% 0';
				hero.style.transform = 'translateX(-50%) scale(' + fmt( Math.max( 0.7, ( limit - top ) / h ) ) + ')';
			}
		}
		if ( cue ) {
			const half = a.fw * a.s * 0.47;
			const right = rest() + half + 24;
			const cw = cue.offsetWidth / 2;
			cue.style.left = W / 2 - cw < right && W / 2 + cw > rest() - half ? fmt( Math.min( W - cw - 12, ( right + W ) / 2 ) ) + 'px' : '';
		}
	}

	function layoutStops() {
		const narrow = W < 760;
		const side = clamp( W * 0.05, 16, 80 );
		const top = headerBottom() + ( narrow ? 14 : 22 );
		for ( let i = 1; i < N; i++ ) {
			const board = groups[ i ] && groups[ i ].querySelector( '.en-board' );
			if ( ! board ) {
				continue;
			}
			const a = actorFor( SEASONS[ sceneOf[ i ] ] );
			// Where the posts are planted: in the path, a little behind her feet (in autumn: in
			// the river, near the bank). It scrolls with her, so the base stays on the ground.
			const path = H - groundFor( a.season ) - shownH * ( a.free ? 0.05 : 0.03 );
			board.style.transform = 'none';
			const bw = board.offsetWidth;
			const bh = board.offsetHeight;
			// What sticks out above the board (crest, roof) must stay below the header too.
			let over = 0;
			board.querySelectorAll( '.en-board__crest, .en-board__roof' ).forEach( ( el ) => {
				over = Math.max( over, -el.offsetTop );
			} );
			const x0 = side;
			const x1 = W - ( narrow ? side : RAIL + side );
			const y0 = top + over;
			const y1 = path - ( narrow ? 24 : 56 ); // A bit of the legs stays visible.
			const cards = groups[ i ].querySelector( '.en-cards' );
			if ( cards ) {
				placeCards( board, cards, { x0, x1, y0, y1, top, path, narrow, bw, bh } );
				continue;
			}
			// About 60 % of the frame at most: the landscape stays the picture.
			const s = Math.min( 1, ( narrow ? x1 - x0 : W * 0.62 ) / bw, ( y1 - y0 ) / bh );
			const free = ( x1 - x0 ) - bw * s;
			const cx = ( x0 + x1 ) / 2 + ( narrow ? 0 : -Math.min( W * 0.04, free / 2 ) );
			const bx = cx - bw * s / 2;
			const by = y0 + Math.max( 0, ( y1 - y0 - bh * s ) * 0.3 );
			board.style.left = fmt( bx ) + 'px';
			board.style.top = fmt( by ) + 'px';
			board.style.transform = 'scale(' + fmt( s ) + ')';
			board.style.setProperty( '--legs', Math.max( 0, Math.round( ( path - by - bh * s ) / s ) ) + 'px' );
		}
	}

	// The spots: the small board with the text on the left, the ten cards beside it
	// (on a phone: under it). The cards stay above her head as far as they can.
	function placeCards( board, cards, z ) {
		const s = Math.min( 1, ( z.narrow ? z.x1 - z.x0 : 460 ) / z.bw, ( z.y1 - z.y0 ) / z.bh );
		const bx = z.x0;
		const by = z.narrow ? z.y0 : z.y0 + Math.max( 0, ( z.y1 - z.y0 - z.bh * s ) * 0.3 );
		board.style.left = fmt( bx ) + 'px';
		board.style.top = fmt( by ) + 'px';
		board.style.transform = 'scale(' + fmt( s ) + ')';
		board.style.setProperty( '--legs', Math.max( 0, Math.round( ( z.path - by - z.bh * s ) / s ) ) + 'px' );
		const cx0 = z.narrow ? z.x0 : bx + z.bw * s + 40;
		const cx1 = z.narrow ? z.x1 : W - RAIL - 8;
		const cy0 = z.narrow ? by + z.bh * s + 40 : z.top + 6;
		const cy1 = z.path - 30;
		cards.style.transform = 'none';
		cards.style.width = fmt( cx1 - cx0 ) + 'px';
		const k = Math.min( 1, ( cy1 - cy0 ) / cards.offsetHeight );
		cards.style.left = fmt( cx0 + ( cx1 - cx0 ) * ( 1 - k ) / 2 ) + 'px';
		cards.style.top = fmt( cy0 ) + 'px';
		cards.style.transform = k < 1 ? 'scale(' + fmt( k ) + ')' : '';
	}

	/* ------------------------------------------------------------ Particles (own clock) */
	const ctx = canvas ? canvas.getContext( '2d' ) : null;
	const particles = [];
	const maple = new Path2D();
	( () => {
		const lobes = [ -90, -18, 54, 126, 198 ];
		lobes.forEach( ( deg, i ) => {
			const tip = deg === 54 || deg === 126 ? 0.65 : 1;
			[ [ -30, 0.4 ], [ -12, 0.72 * tip ], [ 0, tip ], [ 12, 0.72 * tip ] ].forEach( ( [ off, r ], j ) => {
				const ang = ( deg + off ) / DEG;
				const fn = i === 0 && j === 0 ? 'moveTo' : 'lineTo';
				maple[ fn ]( Math.cos( ang ) * r, Math.sin( ang ) * r );
			} );
		} );
		maple.closePath();
	} )();
	const KINDS = {
		spring: { rate: 14, colors: [ '#f6c3cc', '#f0aebb', '#fbdde2', '#e898aa' ], size: [ 5, 9 ], fall: [ 28, 55 ] },
		summer: { rate: 2.2, colors: [ '#6fa653', '#5f9447', '#89b866' ], size: [ 9, 15 ], fall: [ 30, 50 ] },
		autumn: { rate: 6, colors: [ '#d9482b', '#e8692d', '#f09a35', '#c43c28', '#f2b04a' ], size: [ 9, 15 ], fall: [ 40, 70 ] },
		winter: { rate: 26, colors: [ '#ffffff' ], size: [ 1.6, 4.2 ], fall: [ 30, 60 ] },
	};
	// Painted particle sheets (4 × 4 cells, one element per cell), drawn at about `px` wide.
	const SHEETS = {};
	const SHEET_PX = { spring: [ 13, 22 ], summer: [ 22, 34 ], autumn: [ 20, 32 ], winter: [ 5, 16 ] };
	if ( canvas ) {
		Object.keys( KINDS ).forEach( ( kind ) => {
			if ( canvas.dataset[ kind ] ) {
				const img = new Image();
				img.decoding = 'async';
				img.src = canvas.dataset[ kind ];
				SHEETS[ kind ] = img;
			}
		} );
	}
	function spawn( kind, anywhere ) {
		const k = KINDS[ kind ];
		const z = 0.55 + Math.random() * 0.95;
		particles.push( {
			kind, z,
			x: Math.random() * ( W + 200 ) - 50,
			y: anywhere ? Math.random() * H : -20,
			vy: ( k.fall[ 0 ] + Math.random() * ( k.fall[ 1 ] - k.fall[ 0 ] ) ),
			vx: -8 - Math.random() * 14,
			size: k.size[ 0 ] + Math.random() * ( k.size[ 1 ] - k.size[ 0 ] ),
			color: k.colors[ Math.floor( Math.random() * k.colors.length ) ],
			rot: Math.random() * 6.28,
			vr: ( Math.random() - 0.5 ) * 2.4,
			flip: Math.random() * 6.28,
			vflip: 1.5 + Math.random() * 2.5,
			sway: Math.random() * 6.28,
			cell: Math.floor( Math.random() * 16 ),
			px: SHEET_PX[ kind ][ 0 ] + Math.random() * ( SHEET_PX[ kind ][ 1 ] - SHEET_PX[ kind ][ 0 ] ),
		} );
	}
	const spawnDebt = { spring: 0, summer: 0, autumn: 0, winter: 0 };
	function particlesStep( dt, weights ) {
		if ( ! ctx || reduced.matches ) {
			return;
		}
		Object.keys( KINDS ).forEach( ( kind ) => {
			spawnDebt[ kind ] += KINDS[ kind ].rate * weights[ kind ] * dt * ( W / 1440 );
			while ( spawnDebt[ kind ] >= 1 && particles.length < 170 ) {
				spawn( kind, false );
				spawnDebt[ kind ] -= 1;
			}
			spawnDebt[ kind ] = Math.min( spawnDebt[ kind ], 1 );
		} );
		ctx.clearRect( 0, 0, W, H );
		for ( let i = particles.length - 1; i >= 0; i-- ) {
			const p = particles[ i ];
			p.sway += dt * 1.3;
			p.flip += dt * p.vflip;
			p.rot += dt * p.vr;
			p.x += ( p.vx + Math.sin( p.sway ) * 18 ) * dt * p.z;
			p.y += p.vy * dt * p.z;
			if ( p.y > H + 30 || p.x < -80 || p.x > W + 260 ) {
				particles.splice( i, 1 );
				continue;
			}
			// A particle belongs to its season: it fades out with it (not with the scroll).
			const fade = weights[ p.kind ];
			if ( fade < 0.01 ) {
				particles.splice( i, 1 );
				continue;
			}
			const s = p.size * p.z;
			ctx.save();
			ctx.translate( p.x, p.y );
			const sheet = SHEETS[ p.kind ];
			if ( sheet && sheet.complete && sheet.naturalWidth ) {
				// Painted element: rotates and flips as it falls (snow only drifts).
				const cw = sheet.naturalWidth / 4;
				const d = p.px * p.z * 1.7; // The element fills about 60 % of its cell.
				ctx.globalAlpha = ( p.z > 1.3 ? 0.8 : 0.96 ) * fade;
				if ( p.kind !== 'winter' ) {
					ctx.rotate( p.rot );
					ctx.scale( 1, Math.cos( p.flip ) * 0.8 + 0.2 * Math.sign( Math.cos( p.flip ) || 1 ) );
				} else {
					ctx.rotate( p.rot * 0.3 );
				}
				ctx.drawImage( sheet, ( p.cell % 4 ) * cw, Math.floor( p.cell / 4 ) * cw, cw, cw, -d / 2, -d / 2, d, d );
				ctx.restore();
				continue;
			}
			ctx.globalAlpha = ( p.z > 1.3 ? 0.7 : 0.92 ) * fade;
			ctx.fillStyle = p.color;
			if ( p.kind === 'winter' ) {
				ctx.globalAlpha = ( 0.55 + 0.35 * ( p.z - 0.55 ) ) * fade;
				ctx.beginPath();
				ctx.arc( 0, 0, s, 0, 6.283 );
				ctx.fill();
			} else {
				ctx.rotate( p.rot );
				ctx.scale( 1, Math.cos( p.flip ) * 0.85 + 0.15 * Math.sign( Math.cos( p.flip ) || 1 ) );
				ctx.beginPath();
				if ( p.kind === 'autumn' ) {
					ctx.scale( s, s );
					ctx.fill( maple );
				} else if ( p.kind === 'summer' ) {
					ctx.ellipse( 0, 0, s, s * 0.22, 0, 0, 6.283 );
					ctx.fill();
				} else {
					// Sakura petal: rounded, with the small notch at the tip.
					ctx.moveTo( 0, s * 0.55 );
					ctx.bezierCurveTo( s * 0.75, s * 0.25, s * 0.55, -s * 0.55, s * 0.12, -s * 0.6 );
					ctx.lineTo( 0, -s * 0.42 );
					ctx.lineTo( -s * 0.12, -s * 0.6 );
					ctx.bezierCurveTo( -s * 0.55, -s * 0.55, -s * 0.75, s * 0.25, 0, s * 0.55 );
					ctx.fill();
				}
			}
			ctx.restore();
		}
	}

	/* ------------------------------------------------------------ Render */
	// Opacity of a stop's board: appears in its beat, leaves before the next board (a season
	// change hides it behind the foreground piece instead).
	function contentAt( i, u ) {
		const a = fadeIn[ i ];
		const b = fadeOut[ i ];
		if ( ! a || u < a.u0 ) {
			return 0;
		}
		// Season change: shown at once (revealed behind the foreground piece); opening: once
		// the rickshaw has left the screen (end of the first landscape's change).
		let o = a.kind === 'wipe' ? 1 : smooth( ( progress( a, u ) - 0.8 ) / 0.2 );
		if ( b && u >= b.u0 && b !== a ) {
			if ( b.kind === 'fade' ) {
				o *= 1 - smooth( progress( b, u ) );
			} else if ( b.kind === 'wipe' && u >= b.u1 ) {
				o = 0;
			}
		}
		return o;
	}

	// The latest run of a landscape that has started at u (or its first one).
	function lastRunOf( scene, u ) {
		let found = null;
		for ( const g of plan ) {
			if ( g.run && g.run.scene === scene && ( ! found || g.u0 <= u ) ) {
				found = g.run;
			}
		}
		return found;
	}

	let lastSeason = '';
	function render( u, time, dt ) {
		const g = segAt( u );
		const k = progress( g, u );
		const scene = ( g.kind === 'leave' || g.kind === 'wipe' ) && k > 0.5 ? g.to : g.kind === 'wipe' ? g.from : g.scene;
		const season = SEASONS[ scene ] || 'spring';

		// Season change: the foreground piece crosses right → left; x is its centre.
		const wipe = g.kind === 'wipe' ? { w: k * 2 - 1, x: W / 2 - ( k * 2 - 1 ) * ( W / 2 + occW / 2 ) } : null;

		// Landscapes.
		Object.keys( scenes ).forEach( ( key ) => {
			const sc = Number( key );
			const layer = scenes[ key ];
			let visible = sc === g.scene;
			let clip = 'none';
			let opacity = 1;
			let z = 0;
			if ( g.kind === 'leave' ) {
				visible = sc === g.scene || sc === g.to;
				if ( sc === g.to ) {
					opacity = smooth( ( k - 0.3 ) / 0.5 );
					z = 1;
				}
			} else if ( wipe ) {
				visible = sc === g.from || sc === g.to;
				if ( sc === g.to ) {
					clip = 'inset(0 0 0 ' + Math.max( 0, Math.round( wipe.x ) ) + 'px)';
					z = 1;
				}
			}
			layer.el.style.visibility = visible ? 'visible' : 'hidden';
			layer.el.style.clipPath = clip;
			layer.el.style.opacity = opacity < 1 ? fmt( opacity ) : '';
			layer.el.style.zIndex = z;
			if ( visible ) {
				// The run shown by this landscape now (during a season change: the end of the
				// previous one, the start of the next).
				const run = g.run && g.run.scene === sc ? g.run : lastRunOf( sc, u );
				const sh = runScroll( run, u );
				placeScene( layer, backdrop( run, sh ), sh );
			}
		} );

		// Foreground piece of the season change.
		Object.keys( occluders ).forEach( ( to ) => {
			const el = occluders[ to ];
			const on = !! wipe && String( g.to ) === to;
			el.style.visibility = on ? 'visible' : 'hidden';
			if ( on ) {
				el.style.transform = 'translate3d(' + fmt( wipe.x - occW / 2 ) + 'px,0,0)';
			}
		} );
		// Behind it, the old boards on its left, the new ones on its right (see « Stops »).
		const cut = wipe ? Math.max( 0, Math.round( wipe.x ) ) : 0;

		// Traveller.
		const walker = walkerAt( u );
		const walkSeason = SEASONS[ g.kind === 'hold' || g.kind === 'leave' ? 0 : g.scene ] || 'spring';
		actors.forEach( ( a ) => {
			const on = walker.on && a.season === walkSeason;
			a.el.classList.toggle( 'is-active', on );
			if ( ! on ) {
				return;
			}
			let dy = 0;
			let rot = 0;
			let dx = 0;
			let x = walker.x;
			if ( reduced.matches ) {
				// No walk: she stands in the middle of the frame while the stop is shown.
				x = g.kind === 'walk' ? W / 2 : walker.x;
				drawActor( a, 0 );
			} else {
				const pose = poseAt( a, walker.d );
				drawActor( a, pose.frame );
				dx = -pose.rel * a.lock * a.s;
			}
			if ( a.free && ! reduced.matches ) {
				dy = Math.sin( time * 1.7 ) * 2;
				rot = Math.sin( time * 1.25 ) * 0.8;
			}
			a.el.style.transform = 'translate3d(' + fmt( x - a.fw * a.s / 2 + dx ) + 'px,' + fmt( a.y + dy ) + 'px,0) rotate(' + fmt( rot ) + 'deg)';
		} );
		if ( reduced.matches ) {
			actors.forEach( ( a ) => a.el.classList.toggle( 'is-active', a.season === walkSeason && ( g.kind === 'walk' || g.kind === 'hold' ) ) );
		}
		if ( season !== lastSeason ) {
			stage.dataset.season = season;
			lastSeason = season;
		}

		// Corner foliage and particles: the season fades during the sweep.
		const weights = { spring: 0, summer: 0, autumn: 0, winter: 0 };
		if ( wipe ) {
			const m = smooth( wipe.w + 0.5 );
			weights[ SEASONS[ g.from ] ] += 1 - m;
			weights[ SEASONS[ g.to ] ] += m;
		} else {
			weights[ season ] = 1;
		}
		Object.keys( corners ).forEach( ( s ) => {
			corners[ s ].style.opacity = fmt( weights[ s ] );
			corners[ s ].style.visibility = weights[ s ] > 0.01 ? 'visible' : 'hidden';
		} );
		particlesStep( dt, weights );

		// Opening card.
		const hero = g.kind === 'hold' ? 1 : g.kind === 'leave' ? 1 - smooth( k / 0.45 ) : 0;
		wash.style.opacity = fmt( hero );
		if ( cue ) {
			cue.style.opacity = fmt( hero );
		}
		showNote( notes[ 0 ], hero, hero > 0.5 );

		// Stops: each board appears whole (its text is written on it).
		for ( let i = 1; i < N; i++ ) {
			const o = contentAt( i, u );
			setReadable( notes[ i ], o > 0.6 );
			const group = groups[ i ];
			if ( group ) {
				// The next boards of a landscape wait further along the path.
				const place = runOf[ i ];
				const x = place ? place.j * W * pan() - runScroll( place.run, u ) : 0;
				const shown = o > 0.005 && x > -W && x < W;
				group.style.opacity = fmt( o );
				group.style.visibility = shown ? 'visible' : 'hidden';
				group.style.transform = x ? 'translate3d(' + fmt( x ) + 'px,0,0)' : '';
				// Season change: cut where the foreground piece passes (in the group's frame).
				let clip = '';
				if ( wipe && fadeIn[ i ] === g ) {
					clip = 'inset(0 0 0 ' + fmt( cut - x ) + 'px)';
				} else if ( wipe && fadeOut[ i ] === g ) {
					clip = 'inset(0 ' + fmt( W - cut + x ) + 'px 0 0)';
				}
				if ( group.dataset.clip !== clip ) {
					group.dataset.clip = clip;
					group.style.clipPath = clip;
				}
				group.classList.toggle( 'is-on', o > 0.95 );
			}
		}

		// Season rail.
		if ( rail ) {
			rail.classList.toggle( 'is-on', hero < 0.5 && g.kind !== 'close' );
			railItems.forEach( ( li ) => li.classList.toggle( 'is-current', li.dataset.season === season ) );
		}

		// Closing: white veil, red dot, end panel opening.
		const c = g.kind === 'close' ? k : 0;
		flag.style.visibility = c > 0.02 && c < 0.995 ? 'visible' : 'hidden';
		flag.style.setProperty( '--white', fmt( smooth( ( c - 0.1 ) / 0.4 ) ) );
		const dot = smooth( ( c - 0.45 ) / 0.15 );
		flag.style.setProperty( '--dot-scale', fmt( dot * ( 1 + 12 * smooth( ( c - 0.6 ) / 0.3 ) ) ) );
		flag.style.setProperty( '--dot-opacity', fmt( dot ) );
		panel.style.clipPath = 'circle(' + fmt( smooth( ( c - 0.75 ) / 0.25 ) * 160 ) + '% at 50% 50%)';
		const closed = c < 0.98;
		if ( panel.inert !== closed ) {
			panel.inert = closed;
			panel.style.pointerEvents = closed ? 'none' : 'auto';
		}
		if ( u > 0.01 ) {
			document.body.classList.add( 'is-exploring' );
		}
	}

	function showNote( note, o, on ) {
		note.style.opacity = fmt( o );
		note.style.visibility = o > 0.005 ? 'visible' : 'hidden';
		setReadable( note, on );
	}
	function setReadable( note, on ) {
		const hidden = ! on;
		note.classList.toggle( 'is-on', on );
		if ( note.inert !== hidden ) {
			note.inert = hidden;
			note.setAttribute( 'aria-hidden', String( hidden ) );
		}
	}

	/* ------------------------------------------------------------ Motion: the page scroll */
	let u = 0;
	let last = performance.now();

	function range() {
		return track ? Math.max( 1, track.offsetHeight - stage.offsetHeight ) : 1;
	}
	function trackTop() {
		return track ? track.getBoundingClientRect().top + window.scrollY : 0;
	}
	function scrollToU( at, smoothly ) {
		const y = trackTop() + clamp( at / U ) * range();
		window.scrollTo( { top: y, behavior: smoothly && ! reduced.matches ? 'smooth' : 'instant' } );
	}
	function readScroll() {
		const top = track ? track.getBoundingClientRect().top : 0;
		return clamp( -top / range() ) * U;
	}
	// Index of the stop shown at u (0 = opening, N = end panel).
	function stopIndex( at ) {
		let best = 0;
		stopAt.forEach( ( p, i ) => {
			if ( Math.abs( at - p ) < Math.abs( at - stopAt[ best ] ) ) {
				best = i;
			}
		} );
		return best;
	}

	function frame( now ) {
		const dt = Math.min( 0.05, ( now - last ) / 1000 );
		last = now;
		u = readScroll();
		// The arrival starts once the rickshaw's drawings are loaded.
		if ( ! intro.done && ! actorFor( 'spring' ).ready ) {
			intro.t0 = now;
		}
		render( u, now / 1000, dt );
		requestAnimationFrame( frame );
	}

	/* ------------------------------------------------------------ Input
	 * Wheel, trackpad, finger and the usual keys scroll the page (browser). The side
	 * arrows go to the next / previous stop.
	 */
	window.addEventListener( 'keydown', ( event ) => {
		if ( event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ) {
			return;
		}
		if ( event.target.closest && event.target.closest( 'input, textarea, select, details[open]' ) ) {
			return;
		}
		if ( event.key === 'ArrowRight' || event.key === 'ArrowLeft' ) {
			event.preventDefault();
			const here = stopIndex( u );
			let next = here;
			if ( event.key === 'ArrowRight' ) {
				next = u < stopAt[ here ] - 0.05 ? here : here + 1;
			} else {
				next = u > stopAt[ here ] + 0.05 ? here : here - 1;
			}
			scrollToU( stopAt[ clamp( next, 0, N ) ], true );
		}
	} );

	const skip = document.querySelector( '.en-skip-end' );
	if ( skip ) {
		skip.addEventListener( 'click', ( event ) => {
			event.preventDefault();
			scrollToU( U, false );
			const first = panel.querySelector( 'a' );
			if ( first ) {
				setTimeout( () => first.focus( { preventScroll: true } ), 50 );
			}
		} );
	}

	// Leaving through a link remembers the stop (browser « Back ») and the exact place
	// (« Return to the journey » on the reading pages), so the journey resumes there.
	const SAVED = 'arashiyama-en-journey';
	document.querySelectorAll( 'a[href]' ).forEach( ( link ) => link.addEventListener( 'click', () => {
		const url = new URL( location.href );
		url.searchParams.set( 'stop', stopIndex( u ) );
		history.replaceState( null, '', url );
		try {
			sessionStorage.setItem( SAVED, JSON.stringify( { u, at: Date.now() } ) );
		} catch ( e ) {}
	} ) );

	measure();
	let resume = null;
	try {
		resume = JSON.parse( sessionStorage.getItem( SAVED ) || 'null' );
		sessionStorage.removeItem( SAVED );
	} catch ( e ) {}
	let from = '';
	try {
		from = document.referrer ? new URL( document.referrer ).origin : '';
	} catch ( e ) {}
	const startStop = Number( new URLSearchParams( location.search ).get( 'stop' ) ) || 0;
	if ( resume && from === location.origin && Date.now() - resume.at < 6 * 3600e3 ) {
		scrollToU( clamp( Number( resume.u ) || 0, 0, U ), false );
	} else if ( startStop ) {
		// Back from a page (?stop=): return to that stop.
		scrollToU( stopAt[ clamp( startStop, 0, N ) ], false );
	}
	u = readScroll();
	window.addEventListener( 'resize', measure );
	Object.values( scenes ).forEach( ( s ) => {
		if ( s.img && ! s.img.complete ) {
			s.img.addEventListener( 'load', () => {
				buildTile( s );
				measure();
			}, { once: true } );
		}
	} );
	stage.querySelectorAll( '.en-props img' ).forEach( ( img ) => {
		if ( ! img.complete ) {
			img.addEventListener( 'load', layoutStops, { once: true } );
		}
	} );
	if ( document.fonts && document.fonts.ready ) {
		document.fonts.ready.then( layoutStops );
	}
	// A few particles already in the air.
	if ( ! reduced.matches ) {
		for ( let i = 0; i < KINDS.spring.rate * 1.6; i++ ) {
			spawn( 'spring', true );
		}
	}
	requestAnimationFrame( frame );
}() );
