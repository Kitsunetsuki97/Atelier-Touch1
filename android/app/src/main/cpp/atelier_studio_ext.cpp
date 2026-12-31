#include "atelier_studio_ext.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <limits>
#include <numeric>
#include <sstream>

namespace atelier {

namespace {

constexpr float kPi = 3.14159265358979323846f;

inline float clampf(float v, float lo, float hi) noexcept {
    return std::max(lo, std::min(hi, v));
}

inline int32_t clampi(int32_t v, int32_t lo, int32_t hi) noexcept {
    return std::max(lo, std::min(hi, v));
}

inline float dist2d(const Point2D& a, const Point2D& b) noexcept {
    return std::hypot(b.x - a.x, b.y - a.y);
}

inline float pointToSegDistSq(float px, float py, float ax, float ay, float bx, float by) noexcept {
    const float dx = bx - ax;
    const float dy = by - ay;
    const float lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6f) {
        const float ox = px - ax;
        const float oy = py - ay;
        return ox * ox + oy * oy;
    }
    const float t = clampf(((px - ax) * dx + (py - ay) * dy) / lenSq, 0.0f, 1.0f);
    const float ox = px - (ax + t * dx);
    const float oy = py - (ay + t * dy);
    return ox * ox + oy * oy;
}

inline float pointToSegDist(const Point2D& p, const Point2D& a, const Point2D& b) noexcept {
    return std::sqrt(pointToSegDistSq(p.x, p.y, a.x, a.y, b.x, b.y));
}

float polylineLen(const std::vector<Point2D>& pts) noexcept {
    float len = 0.0f;
    for (std::size_t i = 1; i < pts.size(); ++i) {
        len += dist2d(pts[i - 1], pts[i]);
    }
    return len;
}

std::vector<Point2D> resampleLine(const std::vector<Point2D>& pts, std::size_t count) {
    if (pts.size() < 2 || count < 2) return pts;
    const float total = polylineLen(pts);
    if (total < 1e-3f) return {pts[0]};
    const float step = total / static_cast<float>(count - 1);
    std::vector<Point2D> out;
    out.reserve(count);
    out.push_back(pts[0]);
    float accum = 0.0f;
    Point2D prev = pts[0];
    for (std::size_t i = 1; i < pts.size(); ++i) {
        Point2D curr = pts[i];
        float segLen = dist2d(prev, curr);
        while (accum + segLen >= step && out.size() < count) {
            const float remain = step - accum;
            const float ratio = segLen > 1e-6f ? remain / segLen : 0.0f;
            Point2D np{prev.x + (curr.x - prev.x) * ratio, prev.y + (curr.y - prev.y) * ratio};
            out.push_back(np);
            prev = np;
            segLen = dist2d(prev, curr);
            accum = 0.0f;
        }
        accum += segLen;
        prev = curr;
    }
    while (out.size() < count) {
        out.push_back(pts.back());
    }
    return out;
}

void rdpImpl(const std::vector<Point2D>& pts, std::size_t start, std::size_t end, float eps, std::vector<uint8_t>& keep) {
    if (end <= start + 1) return;
    float maxDist = 0.0f;
    std::size_t split = start;
    for (std::size_t i = start + 1; i < end; ++i) {
        const float d = pointToSegDist(pts[i], pts[start], pts[end]);
        if (d > maxDist) {
            maxDist = d;
            split = i;
        }
    }
    if (maxDist > eps) {
        keep[split] = 1;
        rdpImpl(pts, start, split, eps, keep);
        rdpImpl(pts, split, end, eps, keep);
    }
}

std::vector<Point2D> rdpSimplify(const std::vector<Point2D>& pts, float eps) {
    if (pts.size() <= 2) return pts;
    std::vector<uint8_t> keep(pts.size(), 0);
    keep.front() = 1;
    keep.back() = 1;
    rdpImpl(pts, 0, pts.size() - 1, eps, keep);
    std::vector<Point2D> out;
    for (std::size_t i = 0; i < pts.size(); ++i) {
        if (keep[i]) out.push_back(pts[i]);
    }
    return out;
}

std::vector<Point2D> extractClosedCorners(const std::vector<Point2D>& resampled, float bboxDiag, float epsFactor) {
    if (resampled.size() < 4) return resampled;
    std::size_t farIdx = resampled.size() / 2;
    float farDist = -1.0f;
    for (std::size_t i = 1; i < resampled.size(); ++i) {
        const float d = dist2d(resampled[0], resampled[i]);
        if (d > farDist) {
            farDist = d;
            farIdx = i;
        }
    }
    const float eps = bboxDiag * epsFactor;
    std::vector<Point2D> h1(resampled.begin(), resampled.begin() + static_cast<std::ptrdiff_t>(farIdx + 1));
    std::vector<Point2D> h2(resampled.begin() + static_cast<std::ptrdiff_t>(farIdx), resampled.end());
    h2.push_back(resampled[0]);
    auto s1 = rdpSimplify(h1, eps);
    auto s2 = rdpSimplify(h2, eps);
    std::vector<Point2D> corners;
    if (s1.size() > 1) corners.insert(corners.end(), s1.begin(), s1.end() - 1);
    if (s2.size() > 1) corners.insert(corners.end(), s2.begin(), s2.end() - 1);

    const float minEdge = bboxDiag * 0.14f;
    bool changed = true;
    int guard = 0;
    while (changed && corners.size() > 3 && guard < 16) {
        changed = false;
        ++guard;
        for (std::size_t i = 0; i < corners.size(); ++i) {
            const std::size_t nxt = (i + 1) % corners.size();
            if (dist2d(corners[i], corners[nxt]) < minEdge) {
                corners[i] = {(corners[i].x + corners[nxt].x) * 0.5f, (corners[i].y + corners[nxt].y) * 0.5f};
                corners.erase(corners.begin() + static_cast<std::ptrdiff_t>(nxt));
                changed = true;
                break;
            }
        }
        if (changed) continue;
        int flatIdx = -1;
        float maxCos = std::cos(26.0f * kPi / 180.0f);
        const std::size_t n = corners.size();
        for (std::size_t i = 0; i < n; ++i) {
            const auto& prev = corners[(i + n - 1) % n];
            const auto& curr = corners[i];
            const auto& next = corners[(i + 1) % n];
            const float v1x = curr.x - prev.x, v1y = curr.y - prev.y;
            const float v2x = next.x - curr.x, v2y = next.y - curr.y;
            const float l1 = std::hypot(v1x, v1y);
            const float l2 = std::hypot(v2x, v2y);
            if (l1 < 1e-4f || l2 < 1e-4f) continue;
            const float c = (v1x * v2x + v1y * v2y) / (l1 * l2);
            if (c > maxCos) {
                maxCos = c;
                flatIdx = static_cast<int>(i);
            }
        }
        if (flatIdx >= 0) {
            corners.erase(corners.begin() + flatIdx);
            changed = true;
        }
    }
    return corners;
}

float meanDistToPolygon(const std::vector<Point2D>& pts, const std::vector<Point2D>& verts) noexcept {
    if (pts.empty() || verts.empty()) return 1e9f;
    float sum = 0.0f;
    const std::size_t n = verts.size();
    for (const auto& p : pts) {
        float best = std::numeric_limits<float>::infinity();
        for (std::size_t i = 0; i < n; ++i) {
            best = std::min(best, pointToSegDist(p, verts[i], verts[(i + 1) % n]));
        }
        sum += best;
    }
    return sum / static_cast<float>(pts.size());
}

struct OvalFit {
    float cx = 0.0f, cy = 0.0f, rx = 0.0f, ry = 0.0f, angle = 0.0f, aspect = 1.0f, normErr = 1.0f;
};

OvalFit fitOrientedOval(const std::vector<Point2D>& pts, float bboxDiag) noexcept {
    OvalFit res;
    if (pts.empty() || bboxDiag < 1e-3f) return res;
    float mx = 0.0f, my = 0.0f;
    for (const auto& p : pts) {
        mx += p.x;
        my += p.y;
    }
    const float invN = 1.0f / static_cast<float>(pts.size());
    mx *= invN;
    my *= invN;
    float sxx = 0.0f, syy = 0.0f, sxy = 0.0f;
    for (const auto& p : pts) {
        const float dx = p.x - mx;
        const float dy = p.y - my;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
    }
    sxx *= invN;
    syy *= invN;
    sxy *= invN;
    const float ang = 0.5f * std::atan2(2.0f * sxy, sxx - syy);
    const float ca = std::cos(ang);
    const float sa = std::sin(ang);
    float minU = 1e9f, maxU = -1e9f, minV = 1e9f, maxV = -1e9f;
    for (const auto& p : pts) {
        const float dx = p.x - mx;
        const float dy = p.y - my;
        const float u = dx * ca + dy * sa;
        const float v = -dx * sa + dy * ca;
        minU = std::min(minU, u);
        maxU = std::max(maxU, u);
        minV = std::min(minV, v);
        maxV = std::max(maxV, v);
    }
    const float cu = 0.5f * (minU + maxU);
    const float cv = 0.5f * (minV + maxV);
    res.cx = mx + cu * ca - cv * sa;
    res.cy = my + cu * sa + cv * ca;
    res.rx = std::max(1.0f, 0.5f * (maxU - minU));
    res.ry = std::max(1.0f, 0.5f * (maxV - minV));
    res.angle = ang;
    res.aspect = std::min(res.rx, res.ry) / std::max(res.rx, res.ry);

    float errSum = 0.0f;
    for (const auto& p : pts) {
        const float dx = p.x - res.cx;
        const float dy = p.y - res.cy;
        const float u = (dx * ca + dy * sa) / res.rx;
        const float v = (-dx * sa + dy * ca) / res.ry;
        const float r = std::hypot(u, v);
        errSum += std::abs(r - 1.0f) * (res.rx + res.ry) * 0.5f;
    }
    res.normErr = errSum * invN / bboxDiag;
    return res;
}

bool fitSmoothArc(const std::vector<Point2D>& rawPts, float pathLen, float chordLen, RecognizedShape& out) {
    if (chordLen < 30.0f || chordLen < pathLen * 0.34f) return false;
    auto pts = resampleLine(rawPts, 48);
    if (pts.size() < 12) return false;
    const Point2D p0 = pts.front();
    const Point2D p1 = pts.back();
    float numX = 0.0f, numY = 0.0f, den = 0.0f;
    const std::size_t n = pts.size();
    for (std::size_t i = 1; i + 1 < n; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(n - 1);
        const float b0 = (1.0f - t) * (1.0f - t);
        const float b1 = 2.0f * (1.0f - t) * t;
        const float b2 = t * t;
        numX += b1 * (pts[i].x - b0 * p0.x - b2 * p1.x);
        numY += b1 * (pts[i].y - b0 * p0.y - b2 * p1.y);
        den += b1 * b1;
    }
    if (den < 1e-4f) return false;
    const Point2D ctrl{numX / den, numY / den};
    float errSum = 0.0f;
    for (std::size_t i = 0; i < n; ++i) {
        const float t = static_cast<float>(i) / static_cast<float>(n - 1);
        const float b0 = (1.0f - t) * (1.0f - t);
        const float b1 = 2.0f * (1.0f - t) * t;
        const float b2 = t * t;
        const float qx = b0 * p0.x + b1 * ctrl.x + b2 * p1.x;
        const float qy = b0 * p0.y + b1 * ctrl.y + b2 * p1.y;
        errSum += std::hypot(pts[i].x - qx, pts[i].y - qy);
    }
    const float avgErr = errSum / static_cast<float>(n);
    const float chordMidX = 0.5f * (p0.x + p1.x);
    const float chordMidY = 0.5f * (p0.y + p1.y);
    const float bulge = std::hypot(ctrl.x - chordMidX, ctrl.y - chordMidY) / std::max(1.0f, chordLen);
    if (bulge < 0.08f || bulge > 1.35f) return false;
    if (avgErr > std::max(10.0f, chordLen * 0.065f)) return false;

    out.kind = RecognizedShapeKind::Arc;
    out.x0 = p0.x; out.y0 = p0.y;
    out.cx = ctrl.x; out.cy = ctrl.y;
    out.x1 = p1.x; out.y1 = p1.y;
    out.label = "Arc";
    return true;
}

} // namespace

float snapAngle15Deg(float angleRad) noexcept {
    constexpr float step = kPi / 12.0f;
    return std::round(angleRad / step) * step;
}

RecognizedShape recognizeDrawnShape(const std::vector<Point2D>& rawPoints) {
    RecognizedShape none;
    if (rawPoints.size() < 6) return none;
    const float pathLen = polylineLen(rawPoints);
    if (pathLen < 38.0f) return none;

    float minX = rawPoints[0].x, maxX = rawPoints[0].x;
    float minY = rawPoints[0].y, maxY = rawPoints[0].y;
    for (const auto& p : rawPoints) {
        minX = std::min(minX, p.x); maxX = std::max(maxX, p.x);
        minY = std::min(minY, p.y); maxY = std::max(maxY, p.y);
    }
    const float bboxDiag = std::hypot(maxX - minX, maxY - minY);
    if (bboxDiag < 26.0f) return none;

    const Point2D first = rawPoints.front();
    const Point2D last = rawPoints.back();
    const float startEnd = dist2d(first, last);

    if (startEnd > pathLen * 0.88f && startEnd > 34.0f) {
        float maxDev = 0.0f;
        for (const auto& p : rawPoints) maxDev = std::max(maxDev, pointToSegDist(p, first, last));
        if (maxDev < std::max(10.0f, startEnd * 0.082f)) {
            RecognizedShape s;
            s.kind = RecognizedShapeKind::Line;
            s.x0 = first.x; s.y0 = first.y;
            s.x1 = last.x; s.y1 = last.y;
            s.label = "Line";
            return s;
        }
    }

    const bool isClosed = startEnd < std::max(64.0f, bboxDiag * 0.46f) && pathLen > bboxDiag * 1.82f;
    if (!isClosed) {
        RecognizedShape arc;
        if (fitSmoothArc(rawPoints, pathLen, startEnd, arc)) return arc;
        if (startEnd > pathLen * 0.80f && startEnd > 42.0f) {
            float maxDev = 0.0f;
            for (const auto& p : rawPoints) maxDev = std::max(maxDev, pointToSegDist(p, first, last));
            if (maxDev < std::max(15.0f, startEnd * 0.13f)) {
                RecognizedShape s;
                s.kind = RecognizedShapeKind::Line;
                s.x0 = first.x; s.y0 = first.y;
                s.x1 = last.x; s.y1 = last.y;
                s.label = "Line";
                return s;
            }
        }
        return none;
    }

    const auto resampled = resampleLine(rawPoints, 76);
    const OvalFit oval = fitOrientedOval(resampled, bboxDiag);
    const float meanR = 0.5f * (oval.rx + oval.ry);
    float circleErrSum = 0.0f;
    for (const auto& p : resampled) circleErrSum += std::abs(std::hypot(p.x - oval.cx, p.y - oval.cy) - meanR);
    const float circleNormErr = circleErrSum / static_cast<float>(resampled.size()) / bboxDiag;
    const bool circleValid = meanR > 16.0f && oval.aspect >= 0.83f && circleNormErr < 0.085f;
    const bool ovalValid = std::min(oval.rx, oval.ry) > 10.0f && oval.aspect >= 0.18f && oval.aspect < 0.83f && oval.normErr < 0.082f;

    float bestTriErr = 1e9f;
    std::vector<Point2D> bestTri;
    float bestQuadErr = 1e9f;
    std::vector<Point2D> bestQuad;
    bool bestIsSquare = false;
    float bestPolyErr = 1e9f;
    std::vector<Point2D> bestPoly;

    for (float ef : {0.064f, 0.084f, 0.106f}) {
        auto corners = extractClosedCorners(resampled, bboxDiag, ef);
        if (corners.size() == 3) {
            const float e0 = dist2d(corners[0], corners[1]);
            const float e1 = dist2d(corners[1], corners[2]);
            const float e2 = dist2d(corners[2], corners[0]);
            if (std::min({e0, e1, e2}) > bboxDiag * 0.2f) {
                const float err = meanDistToPolygon(resampled, corners) / bboxDiag;
                if (err < bestTriErr) { bestTriErr = err; bestTri = corners; }
            }
        } else if (corners.size() == 4) {
            const float err = meanDistToPolygon(resampled, corners) / bboxDiag;
            if (err < bestQuadErr) {
                bestQuadErr = err;
                bestQuad = corners;
                const float w = 0.5f * (dist2d(corners[0], corners[1]) + dist2d(corners[2], corners[3]));
                const float h = 0.5f * (dist2d(corners[1], corners[2]) + dist2d(corners[3], corners[0]));
                bestIsSquare = std::min(w, h) / std::max(1.0f, std::max(w, h)) >= 0.84f;
            }
        } else if (corners.size() == 5 || corners.size() == 6) {
            float minSide = 1e9f;
            for (std::size_t i = 0; i < corners.size(); ++i) {
                minSide = std::min(minSide, dist2d(corners[i], corners[(i + 1) % corners.size()]));
            }
            if (minSide > bboxDiag * 0.17f) {
                const float err = meanDistToPolygon(resampled, corners) / bboxDiag;
                if (err < bestPolyErr) { bestPolyErr = err; bestPoly = corners; }
            }
        }
    }

    if (!bestTri.empty() && bestTriErr < 0.068f) {
        RecognizedShape s;
        s.kind = RecognizedShapeKind::Triangle;
        s.vertices = std::move(bestTri);
        s.label = "Triangle";
        return s;
    }
    if (!bestQuad.empty() && bestQuadErr < 0.066f) {
        RecognizedShape s;
        s.kind = bestIsSquare ? RecognizedShapeKind::Square : RecognizedShapeKind::Rectangle;
        s.vertices = std::move(bestQuad);
        s.label = bestIsSquare ? "Square" : "Rectangle";
        return s;
    }
    if (!bestPoly.empty() && bestPolyErr < 0.062f && (!circleValid || bestPolyErr < circleNormErr * 0.85f)) {
        RecognizedShape s;
        s.kind = RecognizedShapeKind::Polygon;
        s.vertices = std::move(bestPoly);
        s.label = (s.vertices.size() == 5) ? "Pentagon" : "Hexagon";
        return s;
    }
    if (circleValid) {
        RecognizedShape s;
        s.kind = RecognizedShapeKind::Circle;
        s.cx = oval.cx; s.cy = oval.cy;
        s.rx = meanR; s.ry = meanR;
        s.label = "Circle";
        return s;
    }
    if (ovalValid) {
        RecognizedShape s;
        s.kind = RecognizedShapeKind::Oval;
        s.cx = oval.cx; s.cy = oval.cy;
        s.rx = oval.rx; s.ry = oval.ry;
        s.angle = oval.angle;
        s.label = "Oval";
        return s;
    }
    return none;
}

/* ─── 2. Vector Ink Engine ─── */

std::vector<VectorInkPoint> simplifyVectorPoints(const std::vector<VectorInkPoint>& points, float epsilon) {
    if (points.size() <= 2) return points;
    const float epsSq = epsilon * epsilon;
    std::vector<uint8_t> keep(points.size(), 0);
    keep.front() = 1;
    keep.back() = 1;
    std::vector<std::pair<std::size_t, std::size_t>> stack;
    stack.emplace_back(0, points.size() - 1);
    while (!stack.empty()) {
        auto [start, end] = stack.back();
        stack.pop_back();
        if (end <= start + 1) continue;
        const auto& a = points[start];
        const auto& b = points[end];
        float maxScore = 0.0f;
        std::size_t split = start;
        bool found = false;
        for (std::size_t i = start + 1; i < end; ++i) {
            const auto& p = points[i];
            const float dSq = pointToSegDistSq(p.x, p.y, a.x, a.y, b.x, b.y);
            const float t = static_cast<float>(i - start) / static_cast<float>(end - start);
            const float ip = a.pressure + (b.pressure - a.pressure) * t;
            const float pd = std::abs(p.pressure - ip) * 9.0f;
            const float score = dSq + pd * pd;
            if (score > maxScore) {
                maxScore = score;
                split = i;
                found = true;
            }
        }
        if (found && maxScore > epsSq) {
            keep[split] = 1;
            stack.emplace_back(start, split);
            stack.emplace_back(split, end);
        }
    }
    std::vector<VectorInkPoint> out;
    for (std::size_t i = 0; i < points.size(); ++i) {
        if (keep[i]) out.push_back(points[i]);
    }
    return out;
}

std::vector<Point2D> buildVariableWidthOutline(const VectorInkStroke& stroke) {
    if (stroke.points.empty()) return {};
    std::vector<VectorInkPoint> pts = stroke.points;
    if (pts.size() > 2 && stroke.streamline > 0.02f) {
        const int passes = stroke.streamline > 0.6f ? 2 : 1;
        const float w = clampf(stroke.streamline * 0.42f, 0.05f, 0.4f);
        for (int pass = 0; pass < passes; ++pass) {
            auto next = pts;
            for (std::size_t i = 1; i + 1 < pts.size(); ++i) {
                next[i].x = pts[i].x * (1.0f - w) + 0.5f * (pts[i - 1].x + pts[i + 1].x) * w;
                next[i].y = pts[i].y * (1.0f - w) + 0.5f * (pts[i - 1].y + pts[i + 1].y) * w;
                next[i].pressure = pts[i].pressure * (1.0f - w) + 0.5f * (pts[i - 1].pressure + pts[i + 1].pressure) * w;
            }
            pts.swap(next);
        }
    }

    const float baseR = std::max(0.6f, stroke.baseSize * 0.5f);
    struct Sample { float x, y, r, dist; };
    std::vector<Sample> samples;
    if (pts.size() == 1) {
        const float r = std::max(0.5f, baseR * clampf(pts[0].pressure, 0.15f, 1.0f));
        std::vector<Point2D> poly;
        for (int i = 0; i < 14; ++i) {
            const float a = static_cast<float>(i) / 14.0f * 2.0f * kPi;
            poly.push_back({pts[0].x + std::cos(a) * r, pts[0].y + std::sin(a) * r});
        }
        return poly;
    }

    float totalDist = 0.0f;
    for (std::size_t i = 0; i + 1 < pts.size(); ++i) {
        const auto& p0 = pts[i > 0 ? i - 1 : 0];
        const auto& p1 = pts[i];
        const auto& p2 = pts[i + 1];
        const auto& p3 = pts[std::min(pts.size() - 1, i + 2)];
        const float segLen = std::hypot(p2.x - p1.x, p2.y - p1.y);
        const int steps = clampi(static_cast<int>(std::ceil(segLen / 3.5f)), 1, 28);
        for (int s = 0; s < steps; ++s) {
            if (i > 0 && s == 0) continue;
            const float t = static_cast<float>(s) / static_cast<float>(steps);
            const float t2 = t * t, t3 = t2 * t;
            const float x = 0.5f * (2.0f * p1.x + (-p0.x + p2.x) * t + (2.0f * p0.x - 5.0f * p1.x + 4.0f * p2.x - p3.x) * t2 + (-p0.x + 3.0f * p1.x - 3.0f * p2.x + p3.x) * t3);
            const float y = 0.5f * (2.0f * p1.y + (-p0.y + p2.y) * t + (2.0f * p0.y - 5.0f * p1.y + 4.0f * p2.y - p3.y) * t2 + (-p0.y + 3.0f * p1.y - 3.0f * p2.y + p3.y) * t3);
            const float pr = p1.pressure + (p2.pressure - p1.pressure) * t;
            if (!samples.empty()) totalDist += std::hypot(x - samples.back().x, y - samples.back().y);
            samples.push_back({x, y, pr, totalDist});
        }
    }
    if (!samples.empty()) totalDist += std::hypot(pts.back().x - samples.back().x, pts.back().y - samples.back().y);
    samples.push_back({pts.back().x, pts.back().y, pts.back().pressure, totalDist});

    const float taperRatio = clampf(stroke.taper, 0.0f, 1.0f);
    const float taperLen = std::min(totalDist * 0.28f, std::max(12.0f, stroke.baseSize * 2.4f * taperRatio));
    for (auto& sm : samples) {
        float tf = 1.0f;
        if (taperRatio > 0.02f && taperLen > 0.5f && totalDist > 2.0f) {
            const float e = std::min(clampf(sm.dist / taperLen, 0.0f, 1.0f), clampf((totalDist - sm.dist) / taperLen, 0.0f, 1.0f));
            const float se = e * e * (3.0f - 2.0f * e);
            tf = (1.0f - taperRatio * 0.86f) + taperRatio * 0.86f * se;
        }
        const float pc = std::pow(clampf(sm.r, 0.05f, 1.0f), 0.92f);
        sm.r = std::max(0.35f, baseR * (0.12f + 0.88f * pc) * tf);
    }

    std::vector<Point2D> left, right;
    left.reserve(samples.size());
    right.reserve(samples.size());
    float prevNx = 0.0f, prevNy = -1.0f;
    for (std::size_t i = 0; i < samples.size(); ++i) {
        const auto& prev = samples[i > 0 ? i - 1 : 0];
        const auto& next = samples[std::min(samples.size() - 1, i + 1)];
        const float dx = next.x - prev.x;
        const float dy = next.y - prev.y;
        const float len = std::hypot(dx, dy);
        const float nx = len < 1e-4f ? prevNx : -dy / len;
        const float ny = len < 1e-4f ? prevNy : dx / len;
        prevNx = nx; prevNy = ny;
        left.push_back({samples[i].x + nx * samples[i].r, samples[i].y + ny * samples[i].r});
        right.push_back({samples[i].x - nx * samples[i].r, samples[i].y - ny * samples[i].r});
    }
    left.insert(left.end(), right.rbegin(), right.rend());
    return left;
}

std::string exportVectorStrokesToSvg(
    const std::vector<VectorInkStroke>& strokes,
    int32_t canvasWidth,
    int32_t canvasHeight
) {
    std::ostringstream os;
    os << "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 "
       << canvasWidth << " " << canvasHeight << "\" width=\""
       << canvasWidth << "\" height=\"" << canvasHeight << "\">\n";
    for (const auto& st : strokes) {
        auto poly = buildVariableWidthOutline(st);
        if (poly.size() < 3) continue;
        char hex[16];
        std::snprintf(hex, sizeof(hex), "#%06X", st.argb & 0xFFFFFFu);
        os << "  <path fill=\"" << hex << "\" fill-opacity=\"" << clampf(st.opacity, 0.0f, 1.0f) << "\" d=\"M";
        for (std::size_t i = 0; i < poly.size(); ++i) {
            if (i > 0) os << " L";
            os << poly[i].x << "," << poly[i].y;
        }
        os << " Z\"/>\n";
    }
    os << "</svg>\n";
    return os.str();
}

bool pointInPolygon(const std::vector<Point2D>& poly, float x, float y) noexcept {
    if (poly.size() < 3) return false;
    bool inside = false;
    const std::size_t n = poly.size();
    for (std::size_t i = 0, j = n - 1; i < n; j = i++) {
        const float xi = poly[i].x, yi = poly[i].y;
        const float xj = poly[j].x, yj = poly[j].y;
        const bool intersect = ((yi > y) != (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) + 1e-7f) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

void rasterizeVectorStrokeRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    const VectorInkStroke& stroke
) {
    if (width <= 0 || height <= 0 || rgba.size() < static_cast<std::size_t>(width) * height * 4) return;
    auto poly = buildVariableWidthOutline(stroke);
    if (poly.size() < 3) return;
    float minX = poly[0].x, maxX = poly[0].x, minY = poly[0].y, maxY = poly[0].y;
    for (const auto& p : poly) {
        minX = std::min(minX, p.x); maxX = std::max(maxX, p.x);
        minY = std::min(minY, p.y); maxY = std::max(maxY, p.y);
    }
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(minX)), 0, width - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(minY)), 0, height - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(maxX)), 0, width - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(maxY)), 0, height - 1);
    const float sr = ((stroke.argb >> 16) & 0xFFu) / 255.0f;
    const float sg = ((stroke.argb >> 8) & 0xFFu) / 255.0f;
    const float sb = (stroke.argb & 0xFFu) / 255.0f;
    const float saBase = clampf(stroke.opacity, 0.0f, 1.0f);

    for (int32_t y = y0; y <= y1; ++y) {
        for (int32_t x = x0; x <= x1; ++x) {
            int cov = 0;
            if (pointInPolygon(poly, x + 0.25f, y + 0.25f)) ++cov;
            if (pointInPolygon(poly, x + 0.75f, y + 0.25f)) ++cov;
            if (pointInPolygon(poly, x + 0.25f, y + 0.75f)) ++cov;
            if (pointInPolygon(poly, x + 0.75f, y + 0.75f)) ++cov;
            if (cov == 0) continue;
            const float sa = saBase * (cov * 0.25f);
            const std::size_t idx = (static_cast<std::size_t>(y) * width + x) * 4;
            const float da = rgba[idx + 3] / 255.0f;
            const float outA = sa + da * (1.0f - sa);
            if (outA > 1e-4f) {
                rgba[idx + 0] = static_cast<uint8_t>(clampf((sr * sa + (rgba[idx + 0] / 255.0f) * (1.0f - sa)) * 255.0f, 0.0f, 255.0f));
                rgba[idx + 1] = static_cast<uint8_t>(clampf((sg * sa + (rgba[idx + 1] / 255.0f) * (1.0f - sa)) * 255.0f, 0.0f, 255.0f));
                rgba[idx + 2] = static_cast<uint8_t>(clampf((sb * sa + (rgba[idx + 2] / 255.0f) * (1.0f - sa)) * 255.0f, 0.0f, 255.0f));
                rgba[idx + 3] = static_cast<uint8_t>(clampf(outA * 255.0f, 0.0f, 255.0f));
            }
        }
    }
}

/* ─── 3. Projective Homography Solver & Inverse Warp ─── */

bool isAffineQuad(const Point2D q[4], float eps) noexcept {
    const float dx = (q[1].x - q[0].x) - (q[2].x - q[3].x);
    const float dy = (q[1].y - q[0].y) - (q[2].y - q[3].y);
    return std::hypot(dx, dy) <= eps;
}

static Mat3 solveAffine(float sx, float sy, float sw, float sh, const Point2D q[4]) noexcept {
    const float invW = 1.0f / std::max(1e-5f, sw);
    const float invH = 1.0f / std::max(1e-5f, sh);
    const float a = (q[1].x - q[0].x) * invW;
    const float b = (q[1].y - q[0].y) * invW;
    const float c = (q[3].x - q[0].x) * invH;
    const float d = (q[3].y - q[0].y) * invH;
    const float e = q[0].x - a * sx - c * sy;
    const float f = q[0].y - b * sx - d * sy;
    return {{a, c, e, b, d, f, 0.0f, 0.0f, 1.0f}};
}

Mat3 solveHomographyFromQuad(float srcX, float srcY, float srcW, float srcH, const Point2D q[4]) noexcept {
    if (isAffineQuad(q)) return solveAffine(srcX, srcY, srcW, srcH, q);
    const Point2D s[4] = {
        {srcX, srcY},
        {srcX + srcW, srcY},
        {srcX + srcW, srcY + srcH},
        {srcX, srcY + srcH},
    };
    double A[8][9] = {};
    for (int i = 0; i < 4; ++i) {
        const double sx = s[i].x, sy = s[i].y;
        const double dx = q[i].x, dy = q[i].y;
        A[2 * i][0] = sx; A[2 * i][1] = sy; A[2 * i][2] = 1.0;
        A[2 * i][6] = -dx * sx; A[2 * i][7] = -dx * sy; A[2 * i][8] = dx;
        A[2 * i + 1][3] = sx; A[2 * i + 1][4] = sy; A[2 * i + 1][5] = 1.0;
        A[2 * i + 1][6] = -dy * sx; A[2 * i + 1][7] = -dy * sy; A[2 * i + 1][8] = dy;
    }
    for (int col = 0; col < 8; ++col) {
        int piv = col;
        double best = std::abs(A[col][col]);
        for (int row = col + 1; row < 8; ++row) {
            if (std::abs(A[row][col]) > best) { best = std::abs(A[row][col]); piv = row; }
        }
        if (best < 1e-10) return solveAffine(srcX, srcY, srcW, srcH, q);
        if (piv != col) {
            for (int j = 0; j <= 8; ++j) std::swap(A[col][j], A[piv][j]);
        }
        const double div = A[col][col];
        for (int j = col; j <= 8; ++j) A[col][j] /= div;
        for (int row = 0; row < 8; ++row) {
            if (row == col) continue;
            const double f = A[row][col];
            if (std::abs(f) < 1e-12) continue;
            for (int j = col; j <= 8; ++j) A[row][j] -= f * A[col][j];
        }
    }
    return {{
        static_cast<float>(A[0][8]), static_cast<float>(A[1][8]), static_cast<float>(A[2][8]),
        static_cast<float>(A[3][8]), static_cast<float>(A[4][8]), static_cast<float>(A[5][8]),
        static_cast<float>(A[6][8]), static_cast<float>(A[7][8]), 1.0f
    }};
}

bool invertMat3(const Mat3& in, Mat3& out) noexcept {
    const double* m = nullptr;
    (void)m;
    const double a = in.m[0], b = in.m[1], c = in.m[2];
    const double d = in.m[3], e = in.m[4], f = in.m[5];
    const double g = in.m[6], h = in.m[7], i = in.m[8];
    const double det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    if (std::abs(det) < 1e-12) return false;
    const double inv = 1.0 / det;
    out.m[0] = static_cast<float>((e * i - f * h) * inv);
    out.m[1] = static_cast<float>((c * h - b * i) * inv);
    out.m[2] = static_cast<float>((b * f - c * e) * inv);
    out.m[3] = static_cast<float>((f * g - d * i) * inv);
    out.m[4] = static_cast<float>((a * i - c * g) * inv);
    out.m[5] = static_cast<float>((c * d - a * f) * inv);
    out.m[6] = static_cast<float>((d * h - e * g) * inv);
    out.m[7] = static_cast<float>((b * g - a * h) * inv);
    out.m[8] = static_cast<float>((a * e - b * d) * inv);
    return true;
}

Point2D projectHomographyPoint(const Mat3& H, float x, float y) noexcept {
    const float w = H.m[6] * x + H.m[7] * y + H.m[8];
    const float invW = std::abs(w) > 1e-7f ? 1.0f / w : 1.0f;
    return {(H.m[0] * x + H.m[1] * y + H.m[2]) * invW, (H.m[3] * x + H.m[4] * y + H.m[5]) * invW};
}

void warpRgbaHomography(
    const std::vector<uint8_t>& srcRgba,
    std::vector<uint8_t>& dstRgba,
    int32_t width,
    int32_t height,
    const Point2D dstQuad[4]
) {
    const std::size_t bytes = static_cast<std::size_t>(width) * height * 4;
    dstRgba.assign(bytes, 0);
    if (width <= 0 || height <= 0 || srcRgba.size() < bytes) return;
    const Mat3 H = solveHomographyFromQuad(0.0f, 0.0f, static_cast<float>(width), static_cast<float>(height), dstQuad);
    Mat3 invH;
    if (!invertMat3(H, invH)) return;
    for (int32_t y = 0; y < height; ++y) {
        for (int32_t x = 0; x < width; ++x) {
            const Point2D sp = projectHomographyPoint(invH, static_cast<float>(x) + 0.5f, static_cast<float>(y) + 0.5f);
            const float fx = sp.x - 0.5f;
            const float fy = sp.y - 0.5f;
            if (fx < -0.5f || fy < -0.5f || fx > width - 0.5f || fy > height - 0.5f) continue;
            const int32_t x0 = clampi(static_cast<int32_t>(std::floor(fx)), 0, width - 1);
            const int32_t y0 = clampi(static_cast<int32_t>(std::floor(fy)), 0, height - 1);
            const int32_t x1 = std::min(width - 1, x0 + 1);
            const int32_t y1 = std::min(height - 1, y0 + 1);
            const float tx = clampf(fx - x0, 0.0f, 1.0f);
            const float ty = clampf(fy - y0, 0.0f, 1.0f);
            const std::size_t i00 = (static_cast<std::size_t>(y0) * width + x0) * 4;
            const std::size_t i10 = (static_cast<std::size_t>(y0) * width + x1) * 4;
            const std::size_t i01 = (static_cast<std::size_t>(y1) * width + x0) * 4;
            const std::size_t i11 = (static_cast<std::size_t>(y1) * width + x1) * 4;
            const std::size_t di = (static_cast<std::size_t>(y) * width + x) * 4;
            for (int c = 0; c < 4; ++c) {
                const float top = srcRgba[i00 + c] + (srcRgba[i10 + c] - srcRgba[i00 + c]) * tx;
                const float bot = srcRgba[i01 + c] + (srcRgba[i11 + c] - srcRgba[i01 + c]) * tx;
                dstRgba[di + c] = static_cast<uint8_t>(clampf(top + (bot - top) * ty, 0.0f, 255.0f));
            }
        }
    }
}

/* ─── 4. Adjustment LUT Engine ─── */

void buildMonotonicCurveLut(const std::vector<CurvePoint>& points, uint8_t outLut[256]) noexcept {
    if (points.empty()) {
        for (int i = 0; i < 256; ++i) outLut[i] = static_cast<uint8_t>(i);
        return;
    }
    std::vector<CurvePoint> sorted = points;
    for (auto& p : sorted) {
        p.x = clampf(p.x, 0.0f, 1.0f);
        p.y = clampf(p.y, 0.0f, 1.0f);
    }
    std::sort(sorted.begin(), sorted.end(), [](const CurvePoint& a, const CurvePoint& b) { return a.x < b.x; });
    std::vector<CurvePoint> pts;
    pts.push_back(sorted[0]);
    for (std::size_t i = 1; i < sorted.size(); ++i) {
        if (sorted[i].x - pts.back().x > 0.005f) pts.push_back(sorted[i]);
        else pts.back() = sorted[i];
    }
    const std::size_t n = pts.size();
    if (n == 1) {
        const uint8_t v = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(pts[0].y * 255.0f)), 0, 255));
        std::memset(outLut, v, 256);
        return;
    }
    std::vector<float> dx(n - 1), secant(n - 1), m(n, 0.0f);
    for (std::size_t i = 0; i + 1 < n; ++i) {
        dx[i] = std::max(1e-5f, pts[i + 1].x - pts[i].x);
        secant[i] = (pts[i + 1].y - pts[i].y) / dx[i];
    }
    m[0] = secant[0];
    m[n - 1] = secant[n - 2];
    for (std::size_t i = 1; i + 1 < n; ++i) {
        m[i] = (secant[i - 1] * secant[i] <= 0.0f) ? 0.0f : 0.5f * (secant[i - 1] + secant[i]);
    }
    for (std::size_t i = 0; i + 1 < n; ++i) {
        if (std::abs(secant[i]) < 1e-6f) {
            m[i] = 0.0f; m[i + 1] = 0.0f;
        } else {
            const float a = m[i] / secant[i];
            const float b = m[i + 1] / secant[i];
            const float s = a * a + b * b;
            if (s > 9.0f) {
                const float tau = 3.0f / std::sqrt(s);
                m[i] = tau * a * secant[i];
                m[i + 1] = tau * b * secant[i];
            }
        }
    }
    for (int i = 0; i < 256; ++i) {
        const float x = i / 255.0f;
        if (x <= pts[0].x) {
            outLut[i] = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(pts[0].y * 255.0f)), 0, 255));
            continue;
        }
        if (x >= pts[n - 1].x) {
            outLut[i] = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(pts[n - 1].y * 255.0f)), 0, 255));
            continue;
        }
        std::size_t seg = 0;
        while (seg + 2 < n && x > pts[seg + 1].x) ++seg;
        const float h = dx[seg];
        const float t = clampf((x - pts[seg].x) / h, 0.0f, 1.0f);
        const float t2 = t * t, t3 = t2 * t;
        const float y = (2*t3 - 3*t2 + 1) * pts[seg].y + (t3 - 2*t2 + t) * h * m[seg]
                      + (-2*t3 + 3*t2) * pts[seg + 1].y + (t3 - t2) * h * m[seg + 1];
        outLut[i] = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(y * 255.0f)), 0, 255));
    }
}

void applyCurvesLutRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    const uint8_t lutR[256],
    const uint8_t lutG[256],
    const uint8_t lutB[256],
    float opacity
) {
    const float op = clampf(opacity, 0.0f, 1.0f);
    const std::size_t pxCount = static_cast<std::size_t>(width) * height;
    for (std::size_t p = 0; p < pxCount; ++p) {
        const std::size_t i = p * 4;
        const uint8_t a = rgba[i + 3];
        if (a == 0) continue;
        const float fa = a / 255.0f;
        const uint8_t r = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(rgba[i + 0] / fa)), 0, 255));
        const uint8_t g = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(rgba[i + 1] / fa)), 0, 255));
        const uint8_t b = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(rgba[i + 2] / fa)), 0, 255));
        const float nr = r + (lutR[r] - r) * op;
        const float ng = g + (lutG[g] - g) * op;
        const float nb = b + (lutB[b] - b) * op;
        rgba[i + 0] = static_cast<uint8_t>(clampf(nr * fa, 0.0f, 255.0f));
        rgba[i + 1] = static_cast<uint8_t>(clampf(ng * fa, 0.0f, 255.0f));
        rgba[i + 2] = static_cast<uint8_t>(clampf(nb * fa, 0.0f, 255.0f));
    }
}

void applyLevelsRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float blackPoint,
    float gamma,
    float whitePoint,
    float outBlack,
    float outWhite,
    float opacity
) {
    uint8_t lut[256];
    const float bp = clampf(blackPoint, 0.0f, 0.95f);
    const float wp = std::max(bp + 0.02f, clampf(whitePoint, 0.05f, 1.0f));
    const float invGamma = 1.0f / std::max(0.15f, clampf(gamma, 0.15f, 4.0f));
    const float ob = clampf(outBlack, 0.0f, 1.0f);
    const float ow = clampf(outWhite, 0.0f, 1.0f);
    for (int i = 0; i < 256; ++i) {
        const float n = clampf((i / 255.0f - bp) / (wp - bp), 0.0f, 1.0f);
        const float g = std::pow(n, invGamma);
        const float o = ob + g * (ow - ob);
        lut[i] = static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(o * 255.0f)), 0, 255));
    }
    applyCurvesLutRgba(rgba, width, height, lut, lut, lut, opacity);
}

static void rgb2hsl(float r, float g, float b, float& h, float& s, float& l) noexcept {
    const float maxC = std::max({r, g, b});
    const float minC = std::min({r, g, b});
    l = 0.5f * (maxC + minC);
    const float d = maxC - minC;
    if (d < 1e-5f) { h = 0.0f; s = 0.0f; return; }
    s = l > 0.5f ? d / (2.0f - maxC - minC) : d / (maxC + minC);
    if (maxC == r) h = (g - b) / d + (g < b ? 6.0f : 0.0f);
    else if (maxC == g) h = (b - r) / d + 2.0f;
    else h = (r - g) / d + 4.0f;
    h /= 6.0f;
}

static float hue2rgb(float p, float q, float t) noexcept {
    if (t < 0.0f) t += 1.0f;
    if (t > 1.0f) t -= 1.0f;
    if (t < 1.0f / 6.0f) return p + (q - p) * 6.0f * t;
    if (t < 0.5f) return q;
    if (t < 2.0f / 3.0f) return p + (q - p) * (2.0f / 3.0f - t) * 6.0f;
    return p;
}

void applyHslAdjustRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float hueDeg,
    float satDelta,
    float lightDelta,
    float opacity
) {
    const float op = clampf(opacity, 0.0f, 1.0f);
    const std::size_t pxCount = static_cast<std::size_t>(width) * height;
    for (std::size_t p = 0; p < pxCount; ++p) {
        const std::size_t i = p * 4;
        const uint8_t a = rgba[i + 3];
        if (a == 0) continue;
        const float fa = a / 255.0f;
        const float r = clampf(rgba[i + 0] / (255.0f * fa), 0.0f, 1.0f);
        const float g = clampf(rgba[i + 1] / (255.0f * fa), 0.0f, 1.0f);
        const float b = clampf(rgba[i + 2] / (255.0f * fa), 0.0f, 1.0f);
        float h = 0.0f, s = 0.0f, l = 0.0f;
        rgb2hsl(r, g, b, h, s, l);
        h = std::fmod(h + hueDeg / 360.0f, 1.0f);
        if (h < 0.0f) h += 1.0f;
        s = satDelta >= 0.0f ? clampf(s + (1.0f - s) * satDelta, 0.0f, 1.0f) : clampf(s * (1.0f + satDelta), 0.0f, 1.0f);
        l = lightDelta >= 0.0f ? clampf(l + (1.0f - l) * lightDelta * 0.72f, 0.0f, 1.0f) : clampf(l * (1.0f + lightDelta * 0.82f), 0.0f, 1.0f);
        float nr = l, ng = l, nb = l;
        if (s > 1e-5f) {
            const float q = l < 0.5f ? l * (1.0f + s) : l + s - l * s;
            const float pp = 2.0f * l - q;
            nr = hue2rgb(pp, q, h + 1.0f / 3.0f);
            ng = hue2rgb(pp, q, h);
            nb = hue2rgb(pp, q, h - 1.0f / 3.0f);
        }
        rgba[i + 0] = static_cast<uint8_t>(clampf((r + (nr - r) * op) * fa * 255.0f, 0.0f, 255.0f));
        rgba[i + 1] = static_cast<uint8_t>(clampf((g + (ng - g) * op) * fa * 255.0f, 0.0f, 255.0f));
        rgba[i + 2] = static_cast<uint8_t>(clampf((b + (nb - b) * op) * fa * 255.0f, 0.0f, 255.0f));
    }
}

void applyColorBalanceRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float cyanRed,
    float magentaGreen,
    float yellowBlue,
    float opacity
) {
    const float op = clampf(opacity, 0.0f, 1.0f);
    const std::size_t pxCount = static_cast<std::size_t>(width) * height;
    for (std::size_t p = 0; p < pxCount; ++p) {
        const std::size_t i = p * 4;
        const uint8_t a = rgba[i + 3];
        if (a == 0) continue;
        const float fa = a / 255.0f;
        const float r = clampf(rgba[i + 0] / (255.0f * fa), 0.0f, 1.0f);
        const float g = clampf(rgba[i + 1] / (255.0f * fa), 0.0f, 1.0f);
        const float b = clampf(rgba[i + 2] / (255.0f * fa), 0.0f, 1.0f);
        const float nr = clampf(r + cyanRed * 0.35f * op, 0.0f, 1.0f);
        const float ng = clampf(g + magentaGreen * 0.35f * op, 0.0f, 1.0f);
        const float nb = clampf(b + yellowBlue * 0.35f * op, 0.0f, 1.0f);
        rgba[i + 0] = static_cast<uint8_t>(clampf(nr * fa * 255.0f, 0.0f, 255.0f));
        rgba[i + 1] = static_cast<uint8_t>(clampf(ng * fa * 255.0f, 0.0f, 255.0f));
        rgba[i + 2] = static_cast<uint8_t>(clampf(nb * fa * 255.0f, 0.0f, 255.0f));
    }
}

/* ─── 5. Watercolor Wet-on-Wet Moisture Field ─── */

void WatercolorField::init(int32_t canvasW, int32_t canvasH, int32_t scaleDiv) {
    canvasW_ = std::max(1, canvasW);
    canvasH_ = std::max(1, canvasH);
    scaleDiv_ = std::max(1, scaleDiv);
    gridW_ = std::max(2, (canvasW_ + scaleDiv_ - 1) / scaleDiv_);
    gridH_ = std::max(2, (canvasH_ + scaleDiv_ - 1) / scaleDiv_);
    moisture_.assign(static_cast<std::size_t>(gridW_) * gridH_, 0.0f);
    hasWet_ = false;
}

void WatercolorField::wetSpot(float canvasX, float canvasY, float canvasRadius, float amount) {
    if (gridW_ <= 0 || gridH_ <= 0) return;
    const float gx = canvasX / scaleDiv_;
    const float gy = canvasY / scaleDiv_;
    const float gr = std::max(1.0f, canvasRadius / scaleDiv_);
    const int32_t x0 = clampi(static_cast<int32_t>(std::floor(gx - gr)), 0, gridW_ - 1);
    const int32_t y0 = clampi(static_cast<int32_t>(std::floor(gy - gr)), 0, gridH_ - 1);
    const int32_t x1 = clampi(static_cast<int32_t>(std::ceil(gx + gr)), 0, gridW_ - 1);
    const int32_t y1 = clampi(static_cast<int32_t>(std::ceil(gy + gr)), 0, gridH_ - 1);
    for (int32_t y = y0; y <= y1; ++y) {
        for (int32_t x = x0; x <= x1; ++x) {
            const float d = std::hypot(x - gx, y - gy) / gr;
            if (d >= 1.0f) continue;
            const float falloff = (1.0f - d * d);
            float& cell = moisture_[static_cast<std::size_t>(y) * gridW_ + x];
            cell = clampf(cell + amount * falloff, 0.0f, 1.0f);
            if (cell > 0.05f) hasWet_ = true;
        }
    }
}

void WatercolorField::wetAll(float amount) {
    const float v = clampf(amount, 0.0f, 1.0f);
    std::fill(moisture_.begin(), moisture_.end(), v);
    hasWet_ = v > 0.05f;
}

void WatercolorField::dryAll() {
    std::fill(moisture_.begin(), moisture_.end(), 0.0f);
    hasWet_ = false;
}

void WatercolorField::stepEvaporation(float amount) {
    bool any = false;
    for (float& m : moisture_) {
        m = std::max(0.0f, m - amount);
        if (m > 0.05f) any = true;
    }
    hasWet_ = any;
}

float WatercolorField::sample(int32_t canvasX, int32_t canvasY) const noexcept {
    if (gridW_ <= 0 || gridH_ <= 0 || moisture_.empty()) return 0.0f;
    const int32_t x = clampi(canvasX / scaleDiv_, 0, gridW_ - 1);
    const int32_t y = clampi(canvasY / scaleDiv_, 0, gridH_ - 1);
    return moisture_[static_cast<std::size_t>(y) * gridW_ + x];
}

void WatercolorField::applyBloomToLayerRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float wetness
) const {
    if (!hasWet_ || width <= 0 || height <= 0) return;
    const float wet = clampf(wetness, 0.0f, 1.0f);
    if (wet < 0.05f) return;
    const std::size_t bytes = static_cast<std::size_t>(width) * height * 4;
    if (rgba.size() < bytes) return;

    const int32_t r = clampi(static_cast<int32_t>(std::round(2.0f + wet * 4.0f)), 1, 6);
    std::vector<uint8_t> tmp = rgba;
    // Separable capillary spread strictly confined inside wet paper cells
    for (int32_t y = 0; y < height; ++y) {
        for (int32_t x = 0; x < width; ++x) {
            const float m = sample(x, y);
            if (m < 0.08f) continue;
            float sr = 0, sg = 0, sb = 0, sa = 0, wt = 0;
            for (int32_t dx = -r; dx <= r; ++dx) {
                const int32_t nx = clampi(x + dx, 0, width - 1);
                const float nm = sample(nx, y);
                if (nm < 0.05f) continue;
                const std::size_t si = (static_cast<std::size_t>(y) * width + nx) * 4;
                sr += tmp[si + 0] * nm; sg += tmp[si + 1] * nm; sb += tmp[si + 2] * nm; sa += tmp[si + 3] * nm;
                wt += nm;
            }
            if (wt > 0.001f) {
                const std::size_t di = (static_cast<std::size_t>(y) * width + x) * 4;
                const float blend = m * wet * 0.55f;
                rgba[di + 0] = static_cast<uint8_t>(clampf(rgba[di + 0] * (1.0f - blend) + (sr / wt) * blend, 0.0f, 255.0f));
                rgba[di + 1] = static_cast<uint8_t>(clampf(rgba[di + 1] * (1.0f - blend) + (sg / wt) * blend, 0.0f, 255.0f));
                rgba[di + 2] = static_cast<uint8_t>(clampf(rgba[di + 2] * (1.0f - blend) + (sb / wt) * blend, 0.0f, 255.0f));
                rgba[di + 3] = static_cast<uint8_t>(clampf(rgba[di + 3] * (1.0f - blend) + (sa / wt) * blend, 0.0f, 255.0f));
            }
        }
    }
    tmp = rgba;
    for (int32_t y = 0; y < height; ++y) {
        const int32_t ym = std::max(0, y - 1);
        const int32_t yp = std::min(height - 1, y + 1);
        for (int32_t x = 0; x < width; ++x) {
            const float m = sample(x, y);
            if (m < 0.08f) continue;
            float sr = 0, sg = 0, sb = 0, sa = 0, wt = 0;
            for (int32_t dy = -r; dy <= r; ++dy) {
                const int32_t ny = clampi(y + dy, 0, height - 1);
                const float nm = sample(x, ny);
                if (nm < 0.05f) continue;
                const std::size_t si = (static_cast<std::size_t>(ny) * width + x) * 4;
                sr += tmp[si + 0] * nm; sg += tmp[si + 1] * nm; sb += tmp[si + 2] * nm; sa += tmp[si + 3] * nm;
                wt += nm;
            }
            if (wt > 0.001f) {
                const std::size_t di = (static_cast<std::size_t>(y) * width + x) * 4;
                const float blend = m * wet * 0.55f;
                float pr = rgba[di + 0] * (1.0f - blend) + (sr / wt) * blend;
                float pg = rgba[di + 1] * (1.0f - blend) + (sg / wt) * blend;
                float pb = rgba[di + 2] * (1.0f - blend) + (sb / wt) * blend;
                float pa = rgba[di + 3] * (1.0f - blend) + (sa / wt) * blend;

                if (pa > 3.0f) {
                    const float aNorm = clampf(pa * (1.0f / 255.0f), 0.0f, 1.0f);
                    const float invA = 1.0f / std::max(0.01f, aNorm);
                    float cr = clampf((pr * (1.0f / 255.0f)) * invA, 0.0f, 1.0f);
                    float cg = clampf((pg * (1.0f / 255.0f)) * invA, 0.0f, 1.0f);
                    float cb = clampf((pb * (1.0f / 255.0f)) * invA, 0.0f, 1.0f);

                    // Detect pigment or moisture edge for Beer-Lambert coffee-ring rim & subtle granulation
                    const int32_t xm = std::max(0, x - 1);
                    const int32_t xp = std::min(width - 1, x + 1);
                    const float minNbrA = static_cast<float>(std::min(
                        std::min(tmp[(static_cast<std::size_t>(y) * width + xm) * 4 + 3],
                                 tmp[(static_cast<std::size_t>(y) * width + xp) * 4 + 3]),
                        std::min(tmp[(static_cast<std::size_t>(ym) * width + x) * 4 + 3],
                                 tmp[(static_cast<std::size_t>(yp) * width + x) * 4 + 3])
                    )) * (1.0f / 255.0f);
                    float rim = 0.0f;
                    if (minNbrA < aNorm * 0.52f) {
                        rim = clampf((aNorm - minNbrA) * 0.85f * wet, 0.0f, 0.42f);
                    }
                    if (m > 0.08f && m < 0.34f) {
                        rim = std::max(rim, clampf((0.34f - m) * 1.15f * wet, 0.0f, 0.36f));
                    }
                    // Lightweight procedural cotton-valley tooth modulation
                    uint32_t h = static_cast<uint32_t>(x >> 1) * 374761393u + static_cast<uint32_t>(y >> 1) * 668265263u;
                    h = (h ^ (h >> 13)) * 1274126177u;
                    const float grain = static_cast<float>((h ^ (h >> 16)) & 0xFFFFu) * (1.0f / 65535.0f);
                    const float pool = clampf((0.48f - grain) * 0.28f * wet, 0.0f, 0.20f);
                    const float shift = clampf(rim * 0.46f + pool * 0.32f, 0.0f, 0.38f);
                    if (shift > 0.005f) {
                        const float rimDark = 1.0f - rim * 0.14f;
                        cr = clampf(cr * (1.0f - shift * (1.0f - cr)) * rimDark, 0.0f, 1.0f);
                        cg = clampf(cg * (1.0f - shift * (1.0f - cg)) * rimDark, 0.0f, 1.0f);
                        cb = clampf(cb * (1.0f - shift * (1.0f - cb)) * rimDark, 0.0f, 1.0f);
                    }
                    const float outA = clampf(aNorm * (1.0f + rim * 0.48f + (0.5f - grain) * 0.10f * wet), 0.0f, 1.0f);
                    pr = cr * outA * 255.0f;
                    pg = cg * outA * 255.0f;
                    pb = cb * outA * 255.0f;
                    pa = outA * 255.0f;
                }

                rgba[di + 0] = static_cast<uint8_t>(clampf(pr, 0.0f, 255.0f));
                rgba[di + 1] = static_cast<uint8_t>(clampf(pg, 0.0f, 255.0f));
                rgba[di + 2] = static_cast<uint8_t>(clampf(pb, 0.0f, 255.0f));
                rgba[di + 3] = static_cast<uint8_t>(clampf(pa, 0.0f, 255.0f));
            }
        }
    }
}

/* ─── 6. Multi-Layer Adobe Photoshop (.PSD v1 8BPS) PackBits RLE Codec ─── */

namespace {

void writeU8(std::vector<uint8_t>& b, uint8_t v) { b.push_back(v); }
void writeU16(std::vector<uint8_t>& b, uint16_t v) { b.push_back(static_cast<uint8_t>((v >> 8) & 0xFF)); b.push_back(static_cast<uint8_t>(v & 0xFF)); }
void writeU32(std::vector<uint8_t>& b, uint32_t v) {
    b.push_back(static_cast<uint8_t>((v >> 24) & 0xFF));
    b.push_back(static_cast<uint8_t>((v >> 16) & 0xFF));
    b.push_back(static_cast<uint8_t>((v >> 8) & 0xFF));
    b.push_back(static_cast<uint8_t>(v & 0xFF));
}
void writeTag(std::vector<uint8_t>& b, const char* t) {
    for (int i = 0; i < 4; ++i) b.push_back(static_cast<uint8_t>(t[i]));
}
void patchU32(std::vector<uint8_t>& b, std::size_t off, uint32_t v) {
    b[off] = static_cast<uint8_t>((v >> 24) & 0xFF);
    b[off + 1] = static_cast<uint8_t>((v >> 16) & 0xFF);
    b[off + 2] = static_cast<uint8_t>((v >> 8) & 0xFF);
    b[off + 3] = static_cast<uint8_t>(v & 0xFF);
}

uint16_t readU16(const uint8_t* p) { return static_cast<uint16_t>((p[0] << 8) | p[1]); }
uint32_t readU32(const uint8_t* p) {
    return (static_cast<uint32_t>(p[0]) << 24) | (static_cast<uint32_t>(p[1]) << 16) |
           (static_cast<uint32_t>(p[2]) << 8) | static_cast<uint32_t>(p[3]);
}
int32_t readI32(const uint8_t* p) { return static_cast<int32_t>(readU32(p)); }

const char* blendToPsdKey(int32_t bm) {
    switch (bm) {
        case 1: return "mul ";
        case 2: return "idiv";
        case 3: return "scrn";
        case 4: return "over";
        case 5: return "sLit";
        case 6: return "dark";
        case 7: return "lite";
        case 8: return "div ";
        case 9: return "diff";
        case 10: return "hLit";
        case 11: return "smud";
        default: return "norm";
    }
}

int32_t psdKeyToBlend(const char* k) {
    if (std::memcmp(k, "mul ", 4) == 0) return 1;
    if (std::memcmp(k, "idiv", 4) == 0 || std::memcmp(k, "lbrn", 4) == 0) return 2;
    if (std::memcmp(k, "scrn", 4) == 0 || std::memcmp(k, "lddg", 4) == 0) return 3;
    if (std::memcmp(k, "over", 4) == 0) return 4;
    if (std::memcmp(k, "sLit", 4) == 0) return 5;
    if (std::memcmp(k, "dark", 4) == 0) return 6;
    if (std::memcmp(k, "lite", 4) == 0) return 7;
    if (std::memcmp(k, "div ", 4) == 0) return 8;
    if (std::memcmp(k, "diff", 4) == 0) return 9;
    if (std::memcmp(k, "hLit", 4) == 0) return 10;
    if (std::memcmp(k, "smud", 4) == 0) return 11;
    return 0;
}

void encodePackBitsRow(const uint8_t* row, int32_t len, std::vector<uint8_t>& out) {
    int32_t i = 0;
    while (i < len) {
        int32_t run = 1;
        while (i + run < len && run < 128 && row[i + run] == row[i]) ++run;
        if (run >= 3) {
            out.push_back(static_cast<uint8_t>((257 - run) & 0xFF));
            out.push_back(row[i]);
            i += run;
        } else {
            const int32_t start = i;
            int32_t lit = 0;
            while (i < len && lit < 128) {
                if (i + 2 < len && row[i] == row[i + 1] && row[i] == row[i + 2]) break;
                ++i; ++lit;
            }
            out.push_back(static_cast<uint8_t>((lit - 1) & 0xFF));
            out.insert(out.end(), row + start, row + start + lit);
        }
    }
}

void decodePackBitsRow(const uint8_t* src, std::size_t srcLen, uint8_t* dst, int32_t expectedLen) {
    std::size_t pos = 0;
    int32_t outPos = 0;
    while (pos < srcLen && outPos < expectedLen) {
        const int8_t hdr = static_cast<int8_t>(src[pos++]);
        if (hdr >= 0) {
            const int32_t cnt = hdr + 1;
            for (int32_t i = 0; i < cnt && pos < srcLen && outPos < expectedLen; ++i) {
                dst[outPos++] = src[pos++];
            }
        } else if (hdr != -128) {
            const int32_t cnt = 1 - hdr;
            const uint8_t val = pos < srcLen ? src[pos++] : 0;
            for (int32_t i = 0; i < cnt && outPos < expectedLen; ++i) {
                dst[outPos++] = val;
            }
        }
    }
}

} // namespace

std::vector<uint8_t> encodePsdDocumentBytes(
    int32_t width,
    int32_t height,
    const std::vector<PsdLayerBuffer>& layers,
    const std::vector<uint8_t>& compositeRgba
) {
    std::vector<uint8_t> out;
    if (width <= 0 || height <= 0) return out;
    // File Header (26 bytes)
    writeTag(out, "8BPS");
    writeU16(out, 1); // Version
    for (int i = 0; i < 6; ++i) writeU8(out, 0);
    writeU16(out, 4); // RGBA channels
    writeU32(out, static_cast<uint32_t>(height));
    writeU32(out, static_cast<uint32_t>(width));
    writeU16(out, 8); // 8-bit depth
    writeU16(out, 3); // RGB mode

    // Color Mode Data Section (empty)
    writeU32(out, 0);
    // Image Resources Section (empty)
    writeU32(out, 0);

    // Layer and Mask Information Section
    const std::size_t lmSizeOff = out.size();
    writeU32(out, 0);
    const std::size_t liSizeOff = out.size();
    writeU32(out, 0);
    writeU16(out, static_cast<uint16_t>(layers.size()));

    struct PackedLayer {
        std::vector<uint8_t> chanData[4]; // A, R, G, B
        int32_t top = 0, left = 0, bottom = 0, right = 0;
    };
    std::vector<PackedLayer> packed(layers.size());
    std::vector<uint8_t> rowBuf;
    for (std::size_t li = 0; li < layers.size(); ++li) {
        const auto& L = layers[li];
        auto& P = packed[li];
        const bool hasPx = L.rgba.size() >= static_cast<std::size_t>(width) * height * 4;
        if (hasPx) {
            P.top = 0; P.left = 0; P.bottom = height; P.right = width;
            rowBuf.resize(static_cast<std::size_t>(width));
            // Channels: -1=A (slot 0), 0=R (1), 1=G (2), 2=B (3)
            const int srcIdx[4] = {3, 0, 1, 2};
            for (int c = 0; c < 4; ++c) {
                auto& cd = P.chanData[c];
                writeU16(cd, 1); // PackBits RLE
                const std::size_t countsOff = cd.size();
                cd.resize(countsOff + static_cast<std::size_t>(height) * 2, 0);
                for (int32_t y = 0; y < height; ++y) {
                    for (int32_t x = 0; x < width; ++x) {
                        const std::size_t si = (static_cast<std::size_t>(y) * width + x) * 4;
                        rowBuf[x] = L.rgba[si + srcIdx[c]];
                    }
                    const std::size_t rowStart = cd.size();
                    encodePackBitsRow(rowBuf.data(), width, cd);
                    const uint16_t rowLen = static_cast<uint16_t>(cd.size() - rowStart);
                    cd[countsOff + y * 2] = static_cast<uint8_t>((rowLen >> 8) & 0xFF);
                    cd[countsOff + y * 2 + 1] = static_cast<uint8_t>(rowLen & 0xFF);
                }
            }
        }
        // Layer Record
        writeU32(out, static_cast<uint32_t>(P.top));
        writeU32(out, static_cast<uint32_t>(P.left));
        writeU32(out, static_cast<uint32_t>(P.bottom));
        writeU32(out, static_cast<uint32_t>(P.right));
        writeU16(out, 4); // 4 channels
        const int16_t chanIds[4] = {-1, 0, 1, 2};
        for (int c = 0; c < 4; ++c) {
            writeU16(out, static_cast<uint16_t>(chanIds[c]));
            writeU32(out, static_cast<uint32_t>(P.chanData[c].size()));
        }
        writeTag(out, "8BIM");
        writeTag(out, blendToPsdKey(L.blendMode));
        writeU8(out, static_cast<uint8_t>(clampi(static_cast<int32_t>(std::round(L.opacity * 255.0f)), 0, 255)));
        writeU8(out, L.clipped ? 1 : 0);
        writeU8(out, L.visible ? 0 : 2); // bit 1 = hidden
        writeU8(out, 0);

        const std::size_t extraLenOff = out.size();
        writeU32(out, 0);
        writeU32(out, 0); // layer mask data len
        writeU32(out, 0); // blending ranges len
        // Pascal string padded to 4-byte multiple
        const std::size_t nameLen = std::min<std::size_t>(255, L.name.size());
        writeU8(out, static_cast<uint8_t>(nameLen));
        out.insert(out.end(), L.name.begin(), L.name.begin() + static_cast<std::ptrdiff_t>(nameLen));
        const std::size_t pad = (4 - ((1 + nameLen) % 4)) % 4;
        for (std::size_t p = 0; p < pad; ++p) writeU8(out, 0);
        // Unicode layer name block (luni)
        writeTag(out, "8BIM");
        writeTag(out, "luni");
        const std::size_t luniLenOff = out.size();
        writeU32(out, 0);
        writeU32(out, static_cast<uint32_t>(nameLen));
        for (std::size_t k = 0; k < nameLen; ++k) {
            writeU16(out, static_cast<uint8_t>(L.name[k]));
        }
        if (nameLen % 2 == 1) writeU16(out, 0);
        patchU32(out, luniLenOff, static_cast<uint32_t>(out.size() - luniLenOff - 4));
        patchU32(out, extraLenOff, static_cast<uint32_t>(out.size() - extraLenOff - 4));
    }

    for (const auto& P : packed) {
        for (int c = 0; c < 4; ++c) {
            out.insert(out.end(), P.chanData[c].begin(), P.chanData[c].end());
        }
    }
    const std::size_t liLen = out.size() - liSizeOff - 4;
    if (liLen % 2 == 1) writeU8(out, 0);
    patchU32(out, liSizeOff, static_cast<uint32_t>(out.size() - liSizeOff - 4));
    writeU32(out, 0); // Global layer mask info
    patchU32(out, lmSizeOff, static_cast<uint32_t>(out.size() - lmSizeOff - 4));

    // Merged composite image (PackBits RLE, R G B A)
    writeU16(out, 1);
    const std::size_t compCountsOff = out.size();
    out.resize(compCountsOff + static_cast<std::size_t>(height) * 4 * 2, 0);
    rowBuf.resize(static_cast<std::size_t>(width));
    const bool hasComp = compositeRgba.size() >= static_cast<std::size_t>(width) * height * 4;
    for (int c = 0; c < 4; ++c) {
        for (int32_t y = 0; y < height; ++y) {
            for (int32_t x = 0; x < width; ++x) {
                if (hasComp) rowBuf[x] = compositeRgba[(static_cast<std::size_t>(y) * width + x) * 4 + c];
                else rowBuf[x] = (c == 3) ? 255 : 255;
            }
            const std::size_t rowStart = out.size();
            encodePackBitsRow(rowBuf.data(), width, out);
            const uint16_t rowLen = static_cast<uint16_t>(out.size() - rowStart);
            const std::size_t cntIdx = compCountsOff + (static_cast<std::size_t>(c) * height + y) * 2;
            out[cntIdx] = static_cast<uint8_t>((rowLen >> 8) & 0xFF);
            out[cntIdx + 1] = static_cast<uint8_t>(rowLen & 0xFF);
        }
    }
    return out;
}

bool decodePsdDocumentBytes(const uint8_t* data, std::size_t size, PsdDocument& outDoc) {
    outDoc = PsdDocument{};
    if (!data || size < 26) return false;
    if (std::memcmp(data, "8BPS", 4) != 0) return false;
    if (readU16(data + 4) != 1) return false;
    const uint16_t channels = readU16(data + 12);
    const int32_t height = static_cast<int32_t>(readU32(data + 14));
    const int32_t width = static_cast<int32_t>(readU32(data + 18));
    const uint16_t depth = readU16(data + 22);
    const uint16_t mode = readU16(data + 24);
    if (depth != 8 || mode != 3 || width <= 0 || height <= 0 || width > 8192 || height > 8192 || channels < 3) return false;

    outDoc.width = width;
    outDoc.height = height;
    std::size_t pos = 26;
    if (pos + 4 > size) return false;
    pos += 4 + readU32(data + pos); // Color Mode Data
    if (pos + 4 > size) return false;
    pos += 4 + readU32(data + pos); // Image Resources
    if (pos + 4 > size) return false;
    const uint32_t lmLen = readU32(data + pos);
    pos += 4;
    const std::size_t lmEnd = std::min(size, pos + lmLen);

    if (lmLen >= 6 && pos + 6 <= lmEnd) {
        const uint32_t liLen = readU32(data + pos);
        std::size_t lp = pos + 4;
        const std::size_t liEnd = std::min(lmEnd, lp + liLen);
        if (lp + 2 <= liEnd) {
            const int16_t rawCount = static_cast<int16_t>(readU16(data + lp));
            lp += 2;
            const int32_t layerCount = std::abs(rawCount);
            struct Rec {
                int32_t top, left, bottom, right;
                std::vector<std::pair<int16_t, uint32_t>> chans;
                int32_t blendMode = 0;
                float opacity = 1.0f;
                bool clipped = false;
                bool visible = true;
                std::string name;
            };
            std::vector<Rec> recs;
            bool okRecs = (layerCount > 0 && layerCount <= 128);
            for (int32_t i = 0; okRecs && i < layerCount; ++i) {
                if (lp + 18 > liEnd) { okRecs = false; break; }
                Rec r;
                r.top = readI32(data + lp); r.left = readI32(data + lp + 4);
                r.bottom = readI32(data + lp + 8); r.right = readI32(data + lp + 12);
                const uint16_t nCh = readU16(data + lp + 16);
                lp += 18;
                for (uint16_t c = 0; c < nCh; ++c) {
                    if (lp + 6 > liEnd) { okRecs = false; break; }
                    r.chans.emplace_back(static_cast<int16_t>(readU16(data + lp)), readU32(data + lp + 2));
                    lp += 6;
                }
                if (!okRecs || lp + 16 > liEnd) { okRecs = false; break; }
                // 8BIM + key + opacity + clip + flags + filler + extraLen
                r.blendMode = psdKeyToBlend(reinterpret_cast<const char*>(data + lp + 4));
                r.opacity = data[lp + 8] / 255.0f;
                r.clipped = data[lp + 9] != 0;
                r.visible = (data[lp + 10] & 2) == 0;
                const uint32_t extraLen = readU32(data + lp + 12);
                lp += 16;
                const std::size_t extraEnd = std::min(liEnd, lp + extraLen);
                std::size_t ep = lp;
                if (ep + 4 <= extraEnd) ep += 4 + readU32(data + ep); // mask
                if (ep + 4 <= extraEnd) ep += 4 + readU32(data + ep); // ranges
                if (ep + 1 <= extraEnd) {
                    const uint8_t nLen = data[ep];
                    if (ep + 1 + nLen <= extraEnd) {
                        r.name.assign(reinterpret_cast<const char*>(data + ep + 1), nLen);
                    }
                }
                if (r.name.empty()) r.name = "Layer " + std::to_string(i + 1);
                recs.push_back(std::move(r));
                lp = extraEnd;
            }
            if (okRecs) {
                for (const auto& r : recs) {
                    const int32_t lw = r.right - r.left;
                    const int32_t lh = r.bottom - r.top;
                    PsdLayerBuffer lb;
                    lb.name = r.name;
                    lb.visible = r.visible;
                    lb.opacity = r.opacity;
                    lb.blendMode = r.blendMode;
                    lb.clipped = r.clipped;
                    lb.rgba.assign(static_cast<std::size_t>(width) * height * 4, 0);
                    // Default alpha to 255 inside bbox when layer has RGB only
                    std::vector<uint8_t> rowDec(static_cast<std::size_t>(std::max(1, lw)));
                    for (const auto& [cid, clen] : r.chans) {
                        if (lp + clen > liEnd) break;
                        const uint8_t* cptr = data + lp;
                        lp += clen;
                        if (lw <= 0 || lh <= 0 || clen < 2) continue;
                        const int slot = (cid == -1) ? 3 : (cid >= 0 && cid <= 2 ? cid : -1);
                        if (slot < 0) continue;
                        const uint16_t comp = readU16(cptr);
                        std::size_t cp = 2;
                        if (comp == 0) {
                            for (int32_t y = 0; y < lh; ++y) {
                                const int32_t dy = r.top + y;
                                if (dy >= 0 && dy < height && cp + lw <= clen) {
                                    for (int32_t x = 0; x < lw; ++x) {
                                        const int32_t dx = r.left + x;
                                        if (dx >= 0 && dx < width) {
                                            lb.rgba[(static_cast<std::size_t>(dy) * width + dx) * 4 + slot] = cptr[cp + x];
                                        }
                                    }
                                }
                                cp += lw;
                            }
                        } else if (comp == 1 && cp + static_cast<std::size_t>(lh) * 2 <= clen) {
                            const uint8_t* counts = cptr + cp;
                            cp += static_cast<std::size_t>(lh) * 2;
                            for (int32_t y = 0; y < lh; ++y) {
                                const uint16_t rl = readU16(counts + y * 2);
                                if (cp + rl > clen) break;
                                std::fill(rowDec.begin(), rowDec.end(), 0);
                                decodePackBitsRow(cptr + cp, rl, rowDec.data(), lw);
                                cp += rl;
                                const int32_t dy = r.top + y;
                                if (dy >= 0 && dy < height) {
                                    for (int32_t x = 0; x < lw; ++x) {
                                        const int32_t dx = r.left + x;
                                        if (dx >= 0 && dx < width) {
                                            lb.rgba[(static_cast<std::size_t>(dy) * width + dx) * 4 + slot] = rowDec[x];
                                        }
                                    }
                                }
                            }
                        }
                    }
                    outDoc.layers.push_back(std::move(lb));
                }
            }
        }
    }

    // Fallback to merged composite image if no layer records decoded
    if (outDoc.layers.empty() && lmEnd + 2 <= size) {
        const uint16_t comp = readU16(data + lmEnd);
        std::size_t cp = lmEnd + 2;
        PsdLayerBuffer lb;
        lb.name = "Background";
        lb.rgba.assign(static_cast<std::size_t>(width) * height * 4, 255);
        const int readCh = std::min<int>(4, channels);
        if (comp == 0) {
            for (int c = 0; c < readCh; ++c) {
                for (int32_t y = 0; y < height; ++y) {
                    if (cp + width > size) break;
                    for (int32_t x = 0; x < width; ++x) {
                        lb.rgba[(static_cast<std::size_t>(y) * width + x) * 4 + c] = data[cp + x];
                    }
                    cp += width;
                }
            }
        } else if (comp == 1 && cp + static_cast<std::size_t>(height) * channels * 2 <= size) {
            const uint8_t* counts = data + cp;
            cp += static_cast<std::size_t>(height) * channels * 2;
            std::vector<uint8_t> rowDec(static_cast<std::size_t>(width));
            for (int c = 0; c < channels; ++c) {
                for (int32_t y = 0; y < height; ++y) {
                    const uint16_t rl = readU16(counts + (static_cast<std::size_t>(c) * height + y) * 2);
                    if (cp + rl > size) break;
                    if (c < 4) {
                        std::fill(rowDec.begin(), rowDec.end(), 0);
                        decodePackBitsRow(data + cp, rl, rowDec.data(), width);
                        for (int32_t x = 0; x < width; ++x) {
                            lb.rgba[(static_cast<std::size_t>(y) * width + x) * 4 + c] = rowDec[x];
                        }
                    }
                    cp += rl;
                }
            }
        }
        outDoc.layers.push_back(std::move(lb));
    }
    return !outDoc.layers.empty();
}

} // namespace atelier
