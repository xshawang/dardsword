"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.patchCoolRunPath = patchCoolRunPath;
const path = require("path");
/**
 * @cool-midway/core 的 getRunPath 用 /\(([^)]+)\)/ 解析调用栈。
 * 工程目录名含括号时（如「新建文件夹 (3)」）会截断路径，导致 modules 配置无法加载，
 * 登录时报 Cannot read properties of undefined (reading 'jwt')。
 */
function patchCoolRunPath() {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const loc = require('@cool-midway/core/dist/util/location');
    const LocationUtil = loc.LocationUtil;
    if (!(LocationUtil === null || LocationUtil === void 0 ? void 0 : LocationUtil.prototype) || LocationUtil.prototype.__coolRunPathPatched) {
        return;
    }
    LocationUtil.prototype.getRunPath = function () {
        var _a;
        const stackLine = (new Error().stack || '').split('\n')[2] || '';
        const match = stackLine.match(/\((.+):\d+:\d+\)/) ||
            stackLine.match(/at\s+(.+):\d+:\d+/);
        const callerfile = ((_a = match === null || match === void 0 ? void 0 : match[1]) === null || _a === void 0 ? void 0 : _a.replace(/^file:\/\//, '')) || '';
        const dirPath = path.dirname(callerfile);
        const unixIdx = dirPath.indexOf('/node_modules/');
        const winIdx = dirPath.indexOf('\\node_modules\\');
        const nodeModulesIndex = unixIdx !== -1 ? unixIdx : winIdx;
        if (nodeModulesIndex !== -1) {
            return path.join(dirPath.substring(0, nodeModulesIndex), 'dist');
        }
        return dirPath;
    };
    LocationUtil.prototype.__coolRunPathPatched = true;
}
patchCoolRunPath();
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGF0Y2gtY29vbC1ydW4tcGF0aC5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uL3NyYy9jb21tL3BhdGNoLWNvb2wtcnVuLXBhdGgudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6Ijs7QUFPQSw0Q0F3QkM7QUEvQkQsNkJBQTZCO0FBRTdCOzs7O0dBSUc7QUFDSCxTQUFnQixnQkFBZ0I7SUFDOUIsOERBQThEO0lBQzlELE1BQU0sR0FBRyxHQUFHLE9BQU8sQ0FBQyxzQ0FBc0MsQ0FBQyxDQUFDO0lBQzVELE1BQU0sWUFBWSxHQUFHLEdBQUcsQ0FBQyxZQUFZLENBQUM7SUFDdEMsSUFBSSxDQUFDLENBQUEsWUFBWSxhQUFaLFlBQVksdUJBQVosWUFBWSxDQUFFLFNBQVMsQ0FBQSxJQUFJLFlBQVksQ0FBQyxTQUFTLENBQUMsb0JBQW9CLEVBQUUsQ0FBQztRQUM1RSxPQUFPO0lBQ1QsQ0FBQztJQUVELFlBQVksQ0FBQyxTQUFTLENBQUMsVUFBVSxHQUFHOztRQUNsQyxNQUFNLFNBQVMsR0FBRyxDQUFDLElBQUksS0FBSyxFQUFFLENBQUMsS0FBSyxJQUFJLEVBQUUsQ0FBQyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7UUFDakUsTUFBTSxLQUFLLEdBQ1QsU0FBUyxDQUFDLEtBQUssQ0FBQyxrQkFBa0IsQ0FBQztZQUNuQyxTQUFTLENBQUMsS0FBSyxDQUFDLG1CQUFtQixDQUFDLENBQUM7UUFDdkMsTUFBTSxVQUFVLEdBQUcsQ0FBQSxNQUFBLEtBQUssYUFBTCxLQUFLLHVCQUFMLEtBQUssQ0FBRyxDQUFDLENBQUMsMENBQUUsT0FBTyxDQUFDLFlBQVksRUFBRSxFQUFFLENBQUMsS0FBSSxFQUFFLENBQUM7UUFDL0QsTUFBTSxPQUFPLEdBQUcsSUFBSSxDQUFDLE9BQU8sQ0FBQyxVQUFVLENBQUMsQ0FBQztRQUN6QyxNQUFNLE9BQU8sR0FBRyxPQUFPLENBQUMsT0FBTyxDQUFDLGdCQUFnQixDQUFDLENBQUM7UUFDbEQsTUFBTSxNQUFNLEdBQUcsT0FBTyxDQUFDLE9BQU8sQ0FBQyxrQkFBa0IsQ0FBQyxDQUFDO1FBQ25ELE1BQU0sZ0JBQWdCLEdBQUcsT0FBTyxLQUFLLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLE1BQU0sQ0FBQztRQUMzRCxJQUFJLGdCQUFnQixLQUFLLENBQUMsQ0FBQyxFQUFFLENBQUM7WUFDNUIsT0FBTyxJQUFJLENBQUMsSUFBSSxDQUFDLE9BQU8sQ0FBQyxTQUFTLENBQUMsQ0FBQyxFQUFFLGdCQUFnQixDQUFDLEVBQUUsTUFBTSxDQUFDLENBQUM7UUFDbkUsQ0FBQztRQUNELE9BQU8sT0FBTyxDQUFDO0lBQ2pCLENBQUMsQ0FBQztJQUNGLFlBQVksQ0FBQyxTQUFTLENBQUMsb0JBQW9CLEdBQUcsSUFBSSxDQUFDO0FBQ3JELENBQUM7QUFFRCxnQkFBZ0IsRUFBRSxDQUFDIn0=