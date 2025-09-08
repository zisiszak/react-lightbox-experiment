import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createNewIndexCalc } from './wrapped-index-calc';
import { ASSERT } from './assert';
import { lockBodyScrollEffect } from './lock-body-scroll-effect';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ImageItem {
	imageSrc: string;
}

interface VideoItem {
	videoSrc: string;
	thumbnailSrc?: string;
}

type Item<P extends {} = {}> = (
	| (ImageItem & {
			videoSrc?: undefined;
			thumbnailSrc?: undefined;
	  })
	| (VideoItem & {
			imageSrc?: undefined;
	  })
) &
	P;

type ItemComponentProps<K extends ImageItem | VideoItem, P extends {} = {}> = {
	/** The media (image/video) to render */
	children: React.ReactNode;
	item: K & P;
	index: number;
};
type ItemComponent<P extends {} = {}> = <K extends ImageItem | VideoItem>(
	props: ItemComponentProps<K, P>,
) => React.ReactNode;

export interface LightboxProps<P extends {} = {}> {
	index?: number;
	setIndex?: React.Dispatch<React.SetStateAction<number>>;

	items?: Item<P>[];
	ItemComponent: ItemComponent<P>;

	loops?: boolean;

	loadUnseen?: number;

	swipeOptions?: {
		minTouchMoveLength?: number;
		transition?: boolean;
		easingFunction?: string;
		easingDuration?: number;
	};
}

export function Lightbox<P extends {}>({
	index = 0,
	items = [],
	ItemComponent,
	setIndex,
	loops = false,
	loadUnseen = 2,
	swipeOptions: {
		minTouchMoveLength: swipeMinTouchMoveLength = 50,
		transition: transitionSwipe = true,
		easingFunction: swipeTransitionEasingFunction = 'ease-out',
		easingDuration: swipeTransitionEasingDuration = 0.15,
	} = {},
}: LightboxProps<P>) {
	const swipeTransition = transitionSwipe
		? `transform ${swipeTransitionEasingFunction} ${swipeTransitionEasingDuration}s`
		: 'none';

	const isOpen = index >= 0;
	const item = isOpen && items[index];

	const itemsCount = items.length;
	const maxIndex = itemsCount - 1;

	const indexHasSetter = typeof setIndex === 'function';
	const indexDirectionAllowedRef = useRef<{
		next: boolean;
		prev: boolean;
	}>({
		next: indexHasSetter && (loops || index !== maxIndex),
		prev: indexHasSetter && (loops || index !== 0),
	});
	const updateIndexDirectionAllowed = (index: number) => {
		indexDirectionAllowedRef.current = {
			next: indexHasSetter && (loops || index !== maxIndex),
			prev: indexHasSetter && (loops || index !== 0),
		};
	};

	const close = () =>
		indexHasSetter && updateIndexDirectionAllowed(-1) && setIndex(-1);

	const calcNewIndex =
		indexHasSetter && createNewIndexCalc(itemsCount, loops);

	const shiftIndexBy = (change: number) =>
		void (
			calcNewIndex &&
			setIndex((prev) => {
				const index = calcNewIndex(prev, change);
				updateIndexDirectionAllowed(index);
				return index;
			})
		);
	const toNextIndex = () => shiftIndexBy(1);
	const toPrevIndex = () => shiftIndexBy(-1);

	const rootRef = useRef<HTMLDivElement>(null);
	const containerRef = useRef<HTMLDivElement>(null);
	const [rootState, setRootState] = useState<'open' | 'closed'>(
		isOpen ? 'open' : 'closed',
	);

	const containerWidthRef = useRef<number>(0);
	const pointerStartCoordsRef = useRef<[number, number] | null>(null);
	const afterIndexChangeContainerTranslation = useRef<number>(0);

	useEffect(() => {
		if (!isOpen) return void setRootState('closed');
		setRootState('open');

		ASSERT(
			isOpen && typeof item !== 'undefined',
			`item at index (${index}) is undefined.`,
		);

		return lockBodyScrollEffect();
	}, [isOpen]);

	useEffect(() => {
		const root = rootRef.current;
		if (rootState !== 'open' || !root) return;

		const aborter = new AbortController();
		const handleTransitionFinish = () => {
			aborter.abort();
			setRootState((prev) =>
				// Persist the 'closed' state if the lightbox is closed while the open transition is still running. Seems weird here, but rootState will always be set to 'closed' when !isOpen.
				prev === 'closed' ? 'closed' : 'open',
			);
		};

		root.addEventListener('transitionend', handleTransitionFinish, {
			signal: aborter.signal,
		});
		root.addEventListener('transitioncancel', handleTransitionFinish, {
			signal: aborter.signal,
		});

		return () => aborter.abort();
	}, [rootState]);

	useEffect(() => {
		const container = containerRef.current;
		if (container) {
			container.getAnimations()[0]?.cancel();

			container.style.transition = 'none';

			if (Math.abs(afterIndexChangeContainerTranslation.current) > 5) {
				container.style.transition = swipeTransition;
			}
			container.style.transform = `translateX(0px)`;
		}

		afterIndexChangeContainerTranslation.current = 0;
	}, [index]);

	// Handle interactions with the container
	useEffect(() => {
		const container = containerRef.current;
		if (!isOpen || !container) return;

		containerWidthRef.current = container.getBoundingClientRect().width;

		const handlePointerDown = (e: PointerEvent) => {
			container.style.transition = 'none';
			pointerStartCoordsRef.current = [e.clientX, e.clientY];
		};

		const handlePointerMove = (e: PointerEvent) => {
			if (!pointerStartCoordsRef.current) return;

			const rawDeltaX = e.clientX - pointerStartCoordsRef.current[0];
			const noIndexInSwipeDirection = !(Math.sign(rawDeltaX) === 1
				? indexDirectionAllowedRef.current.prev
				: indexDirectionAllowedRef.current.next);
			const translateX =
				Math.min(
					(noIndexInSwipeDirection ? 0.1 : 0.8) * Math.abs(rawDeltaX),
					containerWidthRef.current,
				) * Math.sign(rawDeltaX);

			container.style.transform = `translateX(${translateX}px)`;
		};

		const handlePointerUp = (e: PointerEvent) => {
			if (!pointerStartCoordsRef.current) return;
			ASSERT(
				pointerStartCoordsRef.current !== null,
				'Touch ended with no start!',
			);

			const rawDeltaX = e.clientX - pointerStartCoordsRef.current[0];
			const noIndexInSwipeDirection = !(Math.sign(rawDeltaX) === 1
				? indexDirectionAllowedRef.current.prev
				: indexDirectionAllowedRef.current.next);
			const translateX =
				Math.min(
					(noIndexInSwipeDirection ? 0.1 : 0.8) * Math.abs(rawDeltaX),
					containerWidthRef.current,
				) * Math.sign(rawDeltaX);

			pointerStartCoordsRef.current = null;

			const shouldChange =
				!noIndexInSwipeDirection &&
				Math.abs(translateX) > swipeMinTouchMoveLength;

			// The moment touch is released, if the index should change, we change it here. But first, we freeze the container translation in place.
			if (shouldChange) {
				const indexChangeSign = (Math.sign(rawDeltaX) * -1) as -1 | 1;

				container.style.transition = 'none';
				container.style.transform = `translateX(${translateX}px)`;

				afterIndexChangeContainerTranslation.current =
					containerWidthRef.current -
						Math.abs(Math.round(translateX)) <
					5
						? 0
						: (containerWidthRef.current - Math.abs(translateX)) *
							indexChangeSign;

				shiftIndexBy(indexChangeSign);
			} else {
				container.style.transition = swipeTransition;
				container.style.transform = `translateX(0px)`;
			}
		};

		window.addEventListener('pointermove', handlePointerMove);
		container.addEventListener('pointerdown', handlePointerDown);
		window.addEventListener('pointerup', handlePointerUp);

		return () => {
			pointerStartCoordsRef.current = null;

			window.removeEventListener('pointermove', handlePointerMove);
			container.removeEventListener('pointerdown', handlePointerDown);
			window.removeEventListener('pointerup', handlePointerUp);
		};
	}, [isOpen]);

	if (!isOpen) return null;

	ASSERT(
		index <= maxIndex,
		`index (${index}) is greater than maxIndex (${maxIndex}).`,
	);
	ASSERT(index >= -1, `index (${index}) is less than -1.`);

	const sliced: number[] = calcNewIndex
		? [
				...new Array(loops ? loadUnseen : Math.min(loadUnseen, index))
					.fill(null)
					.map((_, i) => calcNewIndex(index, i - loadUnseen)),
				index,
				...new Array(
					loops
						? loadUnseen
						: Math.min(index + loadUnseen, itemsCount - 1) - index,
				)
					.fill(null)
					.map((_, i) => calcNewIndex(index, i + 1)),
			]
		: [index];
	const indexAt = sliced.indexOf(index);

	return createPortal(
		<div
			ref={rootRef}
			className={`absolute inset-0 z-50 w-full h-full bg-black bg-opacity-50 transition-all duration-300 touch-none flex items-center justify-center ${rootState === 'closed' ? 'backdrop-blur-0 opacity-0' : 'backdrop-blur-xl opacity-100'}`}
		>
			{/* <button
				className="text-neutral-300 hover:text-white p-4 absolute left-0 top-0 block z-50"
				onPointerDown={close}
			>
				<SquareX />
			</button> */}
			{indexDirectionAllowedRef.current.prev && (
				<button
					onPointerDown={toPrevIndex}
					className="absolute z-40 top-0 bottom-0 left-0 w-fit flex items-center justify-start px-4 text-white text-opacity-75 hover:text-opacity-100"
				>
					<ChevronLeft />
				</button>
			)}
			{indexDirectionAllowedRef.current.next && (
				<button
					onPointerDown={toNextIndex}
					className="absolute z-40 top-0 bottom-0 right-0 w-fit flex items-center justify-end px-4 text-white text-opacity-75 hover:text-opacity-100"
				>
					<ChevronRight />
				</button>
			)}
			<div className="absolute z-30 inset-0 overflow-hidden p-4">
				<div
					className="select-none w-full h-full translate-x-0"
					ref={containerRef}
					style={{
						transform: `translateX(${afterIndexChangeContainerTranslation.current}px)`,
					}}
				>
					{sliced.map((i, j) => {
						const item = items[i]!;
						const { imageSrc, videoSrc, thumbnailSrc } = item;

						const isCurrent = index === i;

						const Wrapper = isCurrent ? ItemComponent : 'div';
						const wrapperProps = (
							isCurrent
								? {
										item,
										index: i,
									}
								: {
										className:
											'absolute top-0 bottom-0 w-full h-full',
										style: {
											left: `${100 * (j - indexAt)}%`,
										},
									}
						) as typeof Wrapper extends 'div'
							? React.HTMLAttributes<HTMLDivElement>
							: ItemComponentProps<ImageItem | VideoItem, P>;

						return (
							<Wrapper
								{...wrapperProps}
								key={i}
								draggable={false}
							>
								<Media
									imageSrc={imageSrc}
									videoSrc={videoSrc}
									thumbnailSrc={thumbnailSrc}
									index={i}
									isCurrent={isCurrent}
								/>
							</Wrapper>
						);
					})}
				</div>
			</div>
		</div>,
		document.body,
	);
}

function Media({
	imageSrc,
	index,
	isCurrent = false,
}: {
	index: number;
	imageSrc?: string;
	videoSrc?: string;
	thumbnailSrc?: string;
	isCurrent?: boolean;
}) {
	if (!imageSrc) return null;

	return (
		<ImageMediaMemo
			isCurrent={isCurrent}
			imageSrc={imageSrc}
			index={index}
		/>
	);
}

const ImageMediaMemo = memo(
	function ({
		imageSrc,
		isCurrent,
	}: {
		imageSrc: string;
		index: number;
		isCurrent: boolean;
	}) {
		return (
			<img
				src={imageSrc}
				draggable={false}
				className="object-contain w-full h-full mx-auto"
				loading={isCurrent ? 'eager' : undefined}
			/>
		);
	},
	(prev, next) =>
		prev.index === next.index && prev.imageSrc === next.imageSrc,
);
