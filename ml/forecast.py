"""Estimate next-snapshot keyword frequency and test against persistence in time order."""
def forecast(counts):
    if len(counts) < 9:
        return {"available": False, "samples": len(counts), "needed": 9}
    import torch
    values = torch.tensor(counts, dtype=torch.float64)
    windows = values.unfold(0, 3, 1)
    x, y = windows[:, :2], windows[:, 2]
    def fit_predict(features, targets, last):
        center = features.mean(0)
        scale = features.std(0, unbiased=False).clamp_min(1)
        norm = (features-center)/scale
        weights = torch.linalg.solve(norm.T @ norm + torch.eye(2, dtype=values.dtype), norm.T @ (targets-targets.mean()))
        return max(0.0, float((last-center)/scale @ weights + targets.mean()))
    errors, baseline = [], []
    for i in range(len(y)-3, len(y)):
        errors.append(abs(fit_predict(x[:i], y[:i], x[i])-float(y[i])))
        baseline.append(abs(float(x[i,-1]-y[i])))
    use_ridge = sum(errors) < sum(baseline)
    return {"available": True, "samples":len(counts), "model":"Torch ridge" if use_ridge else "Last observation",
            "estimate":round(fit_predict(x,y,values[-2:]) if use_ridge else counts[-1],1),
            "ridge_mae":round(sum(errors)/3,2), "baseline_mae":round(sum(baseline)/3,2), "validation_points":3}

