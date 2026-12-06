# @vim3d/geojson

Load GeoJSON for Vim3D scenes at load time and resample it so heavy city and
neighborhood boundaries stay light enough to render. GeoJSON is fetched by the
host when a scene loads; it is never bundled or committed.

```ts
import { simplifyLine } from '@vim3d/geojson';

const light = simplifyLine(ring, 0.0001);
```

`simplifyLine` is Douglas-Peucker simplification with no dependencies. It keeps
the first and last positions and any elevation values.
