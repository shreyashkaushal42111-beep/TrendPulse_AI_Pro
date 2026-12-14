(() => {
    const inspector = document.querySelector(".history-inspector");
    if (!inspector) return;
    const rows = JSON.parse(document.querySelector("#history-series").textContent);
    if (!rows.length) return;
    const timestamps = rows.map(row => Date.parse(row.time));
    const span = timestamps.at(-1) - timestamps[0];
    const ceiling = Math.max(1, ...rows.map(row => row.value));
    const points = rows.map((row, index) => ({
        x: span ? 10 + 620 * (timestamps[index] - timestamps[0]) / span : 320,
        y: 108 - 96 * row.value / ceiling
    }));
    const line = inspector.querySelector("polyline");
    const marker = inspector.querySelector("circle");
    const slider = inspector.querySelector("input");
    const chart = inspector.querySelector("svg");
    line.setAttribute("points", points.map(point => point.x + "," + point.y).join(" "));
    slider.max = rows.length - 1;
    slider.disabled = rows.length === 1;
    const format = new Intl.NumberFormat();
    function select(index) {
        slider.value = index;
        const text = rows[index].label + " · " + format.format(rows[index].value) + " " + inspector.dataset.metric;
        inspector.querySelector("output").textContent = text;
        slider.setAttribute("aria-valuetext", text);
        marker.setAttribute("cx", points[index].x);
        marker.setAttribute("cy", points[index].y);
    }
    slider.addEventListener("input", () => select(Number(slider.value)));
    chart.addEventListener("pointerdown", event => {
        const point = chart.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const screenTransform = chart.getScreenCTM();
        if (!screenTransform) return;
        const x = point.matrixTransform(screenTransform.inverse()).x;
        let nearest = 0;
        for (let i = 1; i < points.length; i++) {
            if (Math.abs(points[i].x - x) < Math.abs(points[nearest].x - x)) nearest = i;
        }
        select(nearest);
    });
    select(rows.length - 1);
    inspector.hidden = false;
})();
