#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace atelier {

/* ─── 1. QuickShape Recognizer (ported from src/utils/shapeRecognizer.ts) ─── */

struct Point2D {
    float x = 0.0f;
    float y = 0.0f;
};

enum class RecognizedShapeKind : int32_t {
    None = 0,
    Line = 1,
    Arc = 2,
    Circle = 3,
    Oval = 4,
    Triangle = 5,
    Square = 6,
    Rectangle = 7,
    Polygon = 8,
};

struct RecognizedShape {
    RecognizedShapeKind kind = RecognizedShapeKind::None;
    float x0 = 0.0f, y0 = 0.0f;
    float x1 = 0.0f, y1 = 0.0f;
    float cx = 0.0f, cy = 0.0f;
    float rx = 0.0f, ry = 0.0f;
    float angle = 0.0f;
    std::vector<Point2D> vertices;
    std::string label;
};

RecognizedShape recognizeDrawnShape(const std::vector<Point2D>& rawPoints);
float snapAngle15Deg(float angleRad) noexcept;

/* ─── 2. Vector Ink Engine (ported from src/utils/vectorInkEngine.ts) ─── */

struct VectorInkPoint {
    float x = 0.0f;
    float y = 0.0f;
    float pressure = 1.0f;
};

struct VectorInkStroke {
    int32_t id = 0;
    uint32_t argb = 0xFF1A1A1Eu;
    float baseSize = 12.0f;
    float opacity = 1.0f;
    float taper = 0.5f;
    float streamline = 0.35f;
    std::vector<VectorInkPoint> points;
};

std::vector<VectorInkPoint> simplifyVectorPoints(
    const std::vector<VectorInkPoint>& points,
    float epsilon = 0.85f
);

std::vector<Point2D> buildVariableWidthOutline(const VectorInkStroke& stroke);

std::string exportVectorStrokesToSvg(
    const std::vector<VectorInkStroke>& strokes,
    int32_t canvasWidth,
    int32_t canvasHeight
);

void rasterizeVectorStrokeRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    const VectorInkStroke& stroke
);

/* ─── 3. Non-Destructive Projective Homography (ported from src/utils/nonDestructiveTransform.ts) ─── */

struct Mat3 {
    float m[9] = {1, 0, 0, 0, 1, 0, 0, 0, 1};
};

bool isAffineQuad(const Point2D quad[4], float eps = 0.65f) noexcept;
Mat3 solveHomographyFromQuad(float srcX, float srcY, float srcW, float srcH, const Point2D dstQuad[4]) noexcept;
bool invertMat3(const Mat3& in, Mat3& out) noexcept;
Point2D projectHomographyPoint(const Mat3& H, float x, float y) noexcept;

void warpRgbaHomography(
    const std::vector<uint8_t>& srcRgba,
    std::vector<uint8_t>& dstRgba,
    int32_t width,
    int32_t height,
    const Point2D dstQuad[4]
);

/* ─── 4. Live Adjustment LUT Engine (ported from src/utils/gpuAdjustmentShader.ts) ─── */

struct CurvePoint {
    float x = 0.0f;
    float y = 0.0f;
};

void buildMonotonicCurveLut(const std::vector<CurvePoint>& points, uint8_t outLut[256]) noexcept;

void applyCurvesLutRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    const uint8_t lutR[256],
    const uint8_t lutG[256],
    const uint8_t lutB[256],
    float opacity
);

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
);

void applyHslAdjustRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float hueDeg,
    float satDelta,
    float lightDelta,
    float opacity
);

void applyColorBalanceRgba(
    std::vector<uint8_t>& rgba,
    int32_t width,
    int32_t height,
    float cyanRed,
    float magentaGreen,
    float yellowBlue,
    float opacity
);

/* ─── 5. Wet-on-Wet Watercolor Moisture Field (ported from src/utils/watercolorPostProcess.ts) ─── */

class WatercolorField {
public:
    void init(int32_t canvasW, int32_t canvasH, int32_t scaleDiv = 4);
    void wetSpot(float canvasX, float canvasY, float canvasRadius, float amount);
    void wetAll(float amount);
    void dryAll();
    void stepEvaporation(float amount);
    float sample(int32_t canvasX, int32_t canvasY) const noexcept;
    bool hasWetness() const noexcept { return hasWet_; }
    void applyBloomToLayerRgba(
        std::vector<uint8_t>& rgba,
        int32_t width,
        int32_t height,
        float wetness
    ) const;

private:
    int32_t canvasW_ = 0;
    int32_t canvasH_ = 0;
    int32_t scaleDiv_ = 4;
    int32_t gridW_ = 0;
    int32_t gridH_ = 0;
    bool hasWet_ = false;
    std::vector<float> moisture_;
};

/* ─── 6. Multi-Layer PSD v1 (8BPS) PackBits RLE Codec (ported from src/utils/psdCodec.ts) ─── */

struct PsdLayerBuffer {
    std::string name;
    bool visible = true;
    float opacity = 1.0f;
    int32_t blendMode = 0; // Atelier BlendMode 0..11
    bool clipped = false;
    std::vector<uint8_t> rgba; // premultiplied or straight RGBA width*height*4
};

struct PsdDocument {
    int32_t width = 0;
    int32_t height = 0;
    std::vector<PsdLayerBuffer> layers;
};

std::vector<uint8_t> encodePsdDocumentBytes(
    int32_t width,
    int32_t height,
    const std::vector<PsdLayerBuffer>& layers,
    const std::vector<uint8_t>& compositeRgba
);

bool decodePsdDocumentBytes(
    const uint8_t* data,
    std::size_t size,
    PsdDocument& outDoc
);

/* ─── 7. Freehand Lasso / Magic Wand Helper ─── */

bool pointInPolygon(const std::vector<Point2D>& poly, float x, float y) noexcept;

} // namespace atelier
