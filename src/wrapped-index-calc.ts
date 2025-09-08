export function calcNewWrappedIndex(
	length: number,
	currentIndex: number,
	change: number,
) {
	if (change > 0) return (currentIndex + change) % length;
	return (length + currentIndex + change) % length;
}

export function calcNewBoundedIndex(
	length: number,
	currentIndex: number,
	change: number,
) {
	return Math.min(Math.max(currentIndex + change, 0), length - 1);
}

export function createNewIndexCalc(length: number, wrap: boolean = false) {
	const func = wrap ? calcNewWrappedIndex : calcNewBoundedIndex;
	return (currentIndex: number, change: number) =>
		func(length, currentIndex, change);
}
